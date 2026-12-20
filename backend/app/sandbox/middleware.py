"""ASGI middleware that binds each /api request to the visitor's private sandbox.

Order of checks for API paths (health, docs and static files are untouched):
1. per-client request rate limit (client address from a configured, non-spoofable source)
2. for state-changing methods: exact same-origin check (Sec-Fetch-Site, then Origin, else the
   origin of Referer) and a bounded, time-limited body read
3. sandbox lookup from the HttpOnly cookie. Only ``GET /api/sandbox/session`` may create a new
   sandbox (per-client and global creation limits, global cap); every other route without a
   valid sandbox gets 401 ``SANDBOX_SESSION_EXPIRED`` so parallel page loads cannot each create
   one
4. per-sandbox write rate limit and per-sandbox / per-client concurrency limits
The sandbox handle is attached to the ASGI scope; ``get_sandbox_db`` reads it. API responses
are marked ``Cache-Control: no-store``. Nothing here logs cookies, tokens or request bodies.
"""

from __future__ import annotations

import time
from collections import OrderedDict
from collections.abc import Callable, Iterable
from http.cookies import CookieError, SimpleCookie

import anyio
from starlette.datastructures import MutableHeaders
from starlette.responses import JSONResponse
from starlette.types import ASGIApp, Message, Receive, Scope, Send

from backend.app.sandbox.manager import SandboxCapacityError, SandboxManager
from backend.app.sandbox.origin import (
    client_bucket,
    normalize_origin,
    origin_for_host,
    origin_of_url,
)

COOKIE_NAME = "br_sandbox"
SCOPE_KEY = "blanket_run_sandbox"
SAFE_METHODS = frozenset({"GET", "HEAD", "OPTIONS"})
# Only real data endpoints use sandboxes; probes of unknown /api paths do not.
SESSION_ROUTE_PREFIXES = (
    "requests",
    "donations",
    "inventory",
    "recommendations",
    "allocations",
    "distributions",
    "sandbox",
)
CLIENT_IP_SOURCES = ("peer", "forwarded_first", "forwarded_rightmost")
_GLOBAL_KEY = "*"


class FixedWindowLimiter:
    """Bounded in-memory fixed-window counter (oldest keys are dropped beyond ``max_keys``)."""

    def __init__(
        self,
        limit: int,
        window_seconds: float,
        max_keys: int = 10_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.limit = limit
        self.window = window_seconds
        self.max_keys = max_keys
        self._clock = clock
        self._buckets: OrderedDict[str, tuple[float, int]] = OrderedDict()

    def __len__(self) -> int:
        return len(self._buckets)

    def hit(self, key: str) -> float | None:
        """Count one hit. Returns None if allowed, else seconds until the window resets."""
        now = self._clock()
        start, count = self._buckets.get(key, (now, 0))
        if now - start >= self.window:
            start, count = now, 0
        if count >= self.limit:
            self._buckets.move_to_end(key)
            return max(1.0, self.window - (now - start))
        self._buckets[key] = (start, count + 1)
        self._buckets.move_to_end(key)
        while len(self._buckets) > self.max_keys:
            self._buckets.popitem(last=False)
        return None


class InFlightCounter:
    """Counts concurrent requests per key. Event-loop only (no awaits between check and use)."""

    def __init__(self, limit: int) -> None:
        self.limit = limit
        self._counts: dict[str, int] = {}

    def __len__(self) -> int:
        return len(self._counts)

    def try_acquire(self, key: str) -> bool:
        current = self._counts.get(key, 0)
        if current >= self.limit:
            return False
        self._counts[key] = current + 1
        return True

    def release(self, key: str) -> None:
        remaining = self._counts.get(key, 0) - 1
        if remaining > 0:
            self._counts[key] = remaining
        else:
            self._counts.pop(key, None)


class SessionGate:
    """Per-sandbox admission queue (event-loop only).

    At most ``max_admitted`` requests per sandbox may be admitted (running or waiting) and only
    ``run_limit`` of them run at once. Waiting happens on the event loop, never in a worker
    thread, so a burst against one sandbox cannot tie up the shared thread pool; a normal
    dashboard load (about eight parallel reads) simply queues for a few milliseconds.
    """

    def __init__(self, max_admitted: int, run_limit: int = 2) -> None:
        self.max_admitted = max_admitted
        self.run_limit = run_limit
        self._entries: dict[str, list] = {}  # key -> [semaphore, admitted count]

    def __len__(self) -> int:
        return len(self._entries)

    def admit(self, key: str) -> anyio.Semaphore | None:
        entry = self._entries.get(key)
        if entry is None:
            entry = self._entries[key] = [anyio.Semaphore(self.run_limit), 0]
        if entry[1] >= self.max_admitted:
            return None
        entry[1] += 1
        return entry[0]

    def leave(self, key: str) -> None:
        entry = self._entries.get(key)
        if entry is None:
            return
        entry[1] -= 1
        if entry[1] <= 0:
            self._entries.pop(key, None)


class _BodyTooLarge(Exception):
    pass


class _ClientDisconnected(Exception):
    pass


def _error(status: int, code: str, message: str, headers: dict[str, str] | None = None) -> JSONResponse:
    merged = {"Cache-Control": "no-store"}
    if headers:
        merged.update(headers)
    return JSONResponse(
        status_code=status,
        content={"detail": {"code": code, "message": message}},
        headers=merged,
    )


def _header(scope: Scope, name: bytes) -> str | None:
    for key, value in scope.get("headers", []):
        if key.lower() == name:
            return value.decode("latin-1")
    return None


def _header_values(scope: Scope, name: bytes) -> list[str]:
    return [value.decode("latin-1") for key, value in scope.get("headers", []) if key.lower() == name]


def _read_cookie(scope: Scope) -> str | None:
    raw = _header(scope, b"cookie")
    if not raw:
        return None
    jar: SimpleCookie = SimpleCookie()
    try:
        jar.load(raw)
    except CookieError:
        return None
    morsel = jar.get(COOKIE_NAME)
    return morsel.value if morsel else None


class SandboxMiddleware:
    def __init__(
        self,
        app: ASGIApp,
        *,
        manager: SandboxManager,
        api_prefix: str,
        max_body_bytes: int,
        writes_per_minute: int,
        requests_per_minute_per_ip: int,
        new_sessions_per_hour_per_ip: int,
        cookie_secure: bool,
        cookie_max_age: int,
        extra_allowed_origins: Iterable[str] = (),
        allowed_origins: Iterable[str] = (),
        client_ip_source: str = "peer",
        trusted_proxy_hops: int = 1,
        new_sessions_per_hour_global: int = 300,
        max_concurrent_per_session: int = 16,
        max_concurrent_per_ip: int = 32,
        body_timeout_seconds: float = 10.0,
        queue_timeout_seconds: float = 5.0,
        limiter_max_keys: int = 10_000,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if client_ip_source not in CLIENT_IP_SOURCES:
            raise ValueError(f"Unknown client_ip_source: {client_ip_source!r}")
        self.app = app
        self.manager = manager
        self.api_prefix = api_prefix.rstrip("/")
        self.health_path = f"{self.api_prefix}/health"
        self.session_path = f"{self.api_prefix}/sandbox/session"
        self.max_body_bytes = max_body_bytes
        self.cookie_secure = cookie_secure
        self.cookie_max_age = cookie_max_age
        # Explicit allow-list: when given, it is the ONLY source of trusted origins.
        self.explicit_origins = frozenset(
            o for o in (normalize_origin(v) for v in allowed_origins) if o
        )
        # Fallback (no explicit list): the request's own Host plus the local CORS origins.
        self.extra_origins = frozenset(
            o for o in (normalize_origin(v) for v in extra_allowed_origins) if o
        )
        self.client_ip_source = client_ip_source
        self.trusted_proxy_hops = max(1, trusted_proxy_hops)
        self.body_timeout = body_timeout_seconds
        self.ip_limiter = FixedWindowLimiter(
            requests_per_minute_per_ip, 60.0, max_keys=limiter_max_keys, clock=clock
        )
        self.write_limiter = FixedWindowLimiter(
            writes_per_minute, 60.0, max_keys=limiter_max_keys, clock=clock
        )
        self.create_limiter = FixedWindowLimiter(
            new_sessions_per_hour_per_ip, 3600.0, max_keys=limiter_max_keys, clock=clock
        )
        self.global_create_limiter = FixedWindowLimiter(
            new_sessions_per_hour_global, 3600.0, max_keys=1, clock=clock
        )
        self.queue_timeout = queue_timeout_seconds
        self.session_gate = SessionGate(max_concurrent_per_session)
        self.ip_inflight = InFlightCounter(max_concurrent_per_ip)

    # ----- helpers -----
    def _is_session_route(self, path: str) -> bool:
        rest = path[len(self.api_prefix) + 1 :]
        first = rest.split("/", 1)[0]
        return first in SESSION_ROUTE_PREFIXES

    def client_key(self, scope: Scope) -> str:
        """Rate-limit key for the caller. Forwarded headers are used only when configured."""
        client = scope.get("client")
        peer = client_bucket(client[0]) if client else None
        if self.client_ip_source != "peer":
            entries = [
                part.strip()
                for value in _header_values(scope, b"x-forwarded-for")
                for part in value.split(",")
                if part.strip()
            ]
            if entries:
                if self.client_ip_source == "forwarded_first":
                    candidate = entries[0]
                else:
                    index = len(entries) - self.trusted_proxy_hops
                    candidate = entries[max(index, 0)]
                bucket = client_bucket(candidate)
                if bucket is not None:
                    return bucket
        return peer or "unknown"

    def _allowed_origins(self, scope: Scope) -> frozenset[str]:
        if self.explicit_origins:
            return self.explicit_origins
        allowed = set(self.extra_origins)
        host = _header(scope, b"host")  # X-Forwarded-Host is deliberately never trusted
        schemes = {str(scope.get("scheme", "http")).lower()}
        if self.cookie_secure:
            schemes.add("https")  # TLS terminated by the platform proxy
        for scheme in schemes & {"http", "https"}:
            origin = origin_for_host(scheme, host)
            if origin:
                allowed.add(origin)
        return frozenset(allowed)

    def _same_origin(self, scope: Scope) -> bool:
        fetch_site = _header(scope, b"sec-fetch-site")
        if fetch_site is not None and fetch_site.strip().lower() != "same-origin":
            return False  # browsers mark cross-site and same-site (sibling host) requests
        origin_header = _header(scope, b"origin")
        if origin_header is not None:
            source = normalize_origin(origin_header)  # "null" and malformed values -> None
        else:
            source = origin_of_url(_header(scope, b"referer"))
        if source is None:
            return False
        return source in self._allowed_origins(scope)

    def _creation_allowed_from_browser_context(self, scope: Scope) -> bool:
        fetch_site = _header(scope, b"sec-fetch-site")
        return fetch_site is None or fetch_site.strip().lower() in ("same-origin", "none")

    def _cookie_header(self, token: str | None) -> tuple[bytes, bytes]:
        parts = [
            f"{COOKIE_NAME}={token or ''}",
            f"Path={self.api_prefix}",
            "HttpOnly",
            "SameSite=Strict",
            f"Max-Age={self.cookie_max_age if token else 0}",
        ]
        if self.cookie_secure:
            parts.append("Secure")
        return b"set-cookie", "; ".join(parts).encode("latin-1")

    async def _buffer_body(self, receive: Receive) -> bytes:
        """Read the whole body within the size and time limits.

        Raises _BodyTooLarge, _ClientDisconnected or TimeoutError."""
        chunks: list[bytes] = []
        size = 0
        with anyio.fail_after(self.body_timeout):
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    raise _ClientDisconnected()
                body = message.get("body", b"")
                size += len(body)
                if size > self.max_body_bytes:
                    raise _BodyTooLarge()
                chunks.append(body)
                if not message.get("more_body", False):
                    return b"".join(chunks)

    @staticmethod
    def _replaying_receive(body: bytes, original: Receive) -> Receive:
        """Return a receive callable that yields the buffered body once, then delegates to the
        ORIGINAL callable (so later calls see the real http.disconnect, never recursion)."""
        state = {"sent": False}

        async def replay() -> Message:
            if not state["sent"]:
                state["sent"] = True
                return {"type": "http.request", "body": body, "more_body": False}
            return await original()

        return replay

    @staticmethod
    def _no_store_send(send: Send, extra: tuple[bytes, bytes] | None = None) -> Send:
        async def wrapped(message: Message) -> None:
            if message["type"] == "http.response.start":
                message = dict(message)
                headers = MutableHeaders(raw=list(message.get("headers", [])))
                headers["Cache-Control"] = "no-store"
                headers.add_vary_header("Cookie")
                raw = list(headers.raw)
                if extra is not None:
                    raw.append(extra)
                message["headers"] = raw
            await send(message)

        return wrapped

    # ----- ASGI entry point -----
    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path: str = scope["path"]
        if not path.startswith(f"{self.api_prefix}/") or path == self.health_path:
            await self.app(scope, receive, send)
            return

        method = scope["method"].upper()
        client_key = self.client_key(scope)

        retry = self.ip_limiter.hit(client_key)
        if retry is not None:
            await _error(
                429, "SANDBOX_RATE_LIMITED",
                "Too many requests. Please wait a moment and try again.",
                {"Retry-After": str(int(retry))},
            )(scope, receive, send)
            return

        if method in ("HEAD", "OPTIONS") or not self._is_session_route(path):
            await self.app(scope, receive, self._no_store_send(send))
            return

        # Per-client concurrency is capped before the body is read, so slow uploads from one
        # client cannot occupy every connection slot.
        if not self.ip_inflight.try_acquire(client_key):
            await _error(
                429, "SANDBOX_TOO_MANY_CONCURRENT",
                "Too many simultaneous requests. Please wait a moment and try again.",
                {"Retry-After": "1"},
            )(scope, receive, send)
            return
        try:
            await self._dispatch(scope, receive, send, method, path, client_key)
        finally:
            self.ip_inflight.release(client_key)

    async def _dispatch(
        self, scope: Scope, receive: Receive, send: Send, method: str, path: str, client_key: str
    ) -> None:
        writing = method not in SAFE_METHODS
        if writing:
            if not self._same_origin(scope):
                await _error(
                    403, "SANDBOX_CROSS_ORIGIN_BLOCKED",
                    "Cross-origin changes are not allowed in the public sandbox.",
                )(scope, receive, send)
                return
            declared = _header(scope, b"content-length")
            if declared is not None and (not declared.isdigit() or int(declared) > self.max_body_bytes):
                await _error(
                    413, "SANDBOX_REQUEST_TOO_LARGE",
                    f"Request body exceeds the {self.max_body_bytes}-byte sandbox limit.",
                )(scope, receive, send)
                return
            try:
                body = await self._buffer_body(receive)
            except _ClientDisconnected:
                return  # nobody is listening; do not run the handler
            except _BodyTooLarge:
                await _error(
                    413, "SANDBOX_REQUEST_TOO_LARGE",
                    f"Request body exceeds the {self.max_body_bytes}-byte sandbox limit.",
                )(scope, receive, send)
                return
            except TimeoutError:
                await _error(
                    408, "SANDBOX_REQUEST_TIMEOUT",
                    "The request body was not received in time. Please try again.",
                )(scope, receive, send)
                return
            receive = self._replaying_receive(body, receive)

        self.manager.sweep()  # throttled internally; cheap when nothing is due
        handle = self.manager.lookup(_read_cookie(scope))
        new_token: str | None = None
        if handle is None:
            creating = method == "GET" and path == self.session_path
            if not creating:
                await _error(
                    401, "SANDBOX_SESSION_EXPIRED",
                    "Your sandbox session has expired or was not found. Reload the page to "
                    "start a fresh sandbox.",
                    {"set-cookie": self._cookie_header(None)[1].decode("latin-1")},
                )(scope, receive, send)
                return
            if not self._creation_allowed_from_browser_context(scope):
                await _error(
                    403, "SANDBOX_CROSS_ORIGIN_BLOCKED",
                    "A sandbox can only be started from the Blanket Run site itself.",
                )(scope, receive, send)
                return
            retry = self.create_limiter.hit(client_key)
            if retry is None:
                retry = self.global_create_limiter.hit(_GLOBAL_KEY)
            if retry is not None:
                await _error(
                    429, "SANDBOX_SESSION_RATE_LIMITED",
                    "Too many new sandboxes from this network. Please try again later.",
                    {"Retry-After": str(int(retry))},
                )(scope, receive, send)
                return
            try:
                new_token, handle = await anyio.to_thread.run_sync(self.manager.create)
            except SandboxCapacityError:
                await _error(
                    503, "SANDBOX_CAPACITY_REACHED",
                    "The public sandbox is at capacity. Please try again in a few minutes.",
                    {"Retry-After": "120"},
                )(scope, receive, send)
                return
        elif writing:
            retry = self.write_limiter.hit(handle.key)
            if retry is not None:
                await _error(
                    429, "SANDBOX_RATE_LIMITED",
                    "Too many changes in a short time. Please wait a moment and try again.",
                    {"Retry-After": str(int(retry))},
                )(scope, receive, send)
                return

        # A brand-new sandbox has no other requests yet, so this never orphans a new cookie.
        semaphore = self.session_gate.admit(handle.key)
        if semaphore is None:
            await _error(
                429, "SANDBOX_TOO_MANY_CONCURRENT",
                "Too many simultaneous requests for this sandbox. Please try again.",
                {"Retry-After": "1"},
            )(scope, receive, send)
            return
        try:
            try:
                with anyio.fail_after(self.queue_timeout):
                    await semaphore.acquire()
            except TimeoutError:
                await _error(
                    503, "SANDBOX_BUSY",
                    "Your sandbox is busy with another action. Please try again.",
                    {"Retry-After": "1"},
                )(scope, receive, send)
                return
            try:
                scope[SCOPE_KEY] = handle
                cookie = self._cookie_header(new_token) if new_token is not None else None
                await self.app(scope, receive, self._no_store_send(send, cookie))
            finally:
                semaphore.release()
        finally:
            self.session_gate.leave(handle.key)
