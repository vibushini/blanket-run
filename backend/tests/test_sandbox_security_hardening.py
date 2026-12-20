"""Regression tests for the interactive-sandbox security hardening phase.

Covers: ASGI body replay, origin / forwarded-header validation, session concurrency and
lifecycle, resource limits, cache and security headers, and inventory integrity under
concurrent requests inside one sandbox.
"""

from __future__ import annotations

import asyncio
import logging
import os
import threading
import time
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.app.core.config import Settings, settings
from backend.app.db.demo_seed import seed_public_demo_data
from backend.app.main import create_app
from backend.app.sandbox.manager import SandboxCapacityError, SandboxManager
from backend.app.sandbox.middleware import (
    COOKIE_NAME,
    SCOPE_KEY,
    FixedWindowLimiter,
    SandboxMiddleware,
)
from backend.app.sandbox.origin import client_bucket, normalize_origin, origin_of_url

BASE = "https://testserver"
SAME_ORIGIN = {"Origin": BASE}

REQUEST_PAYLOAD = {
    "requester_name": "Fictional Test Shelter",
    "requester_type": "shelter",
    "city": "Demo City",
    "locality": "Test Zone",
    "people_count": 8,
    "items": [{"item_type": "thermal_wear", "quantity": 6}],
    "urgency": "high",
    "notes": "",
}
DONATION_PAYLOAD = {
    "donor_name": "Fictional Test Donor",
    "donor_type": "community_group",
    "city": "Demo City",
    "locality": "Test Zone",
    "items": [{"item_type": "thermal_wear", "quantity": 10}],
    "condition": "new",
    "availability": "available_now",
    "handover_preference": "drop_off",
    "notes": "",
}


# ====================================================================== fixtures / helpers
@pytest.fixture()
def sandbox_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    sandbox_dir = tmp_path / "sandboxes"
    monkeypatch.setattr(settings, "public_sandbox_mode", True)
    monkeypatch.setattr(settings, "public_demo_mode", False)
    monkeypatch.setattr(settings, "ai_enabled", False)
    monkeypatch.setattr(settings, "demo_seed_on_startup", False)
    monkeypatch.setattr(settings, "sandbox_dir", str(sandbox_dir))
    monkeypatch.setattr(settings, "frontend_dist_dir", None)
    monkeypatch.setattr(settings, "sandbox_allowed_origins", [])
    monkeypatch.setattr(settings, "sandbox_client_ip_source", "peer")
    monkeypatch.setattr(settings, "database_url", f"sqlite:///{(tmp_path / 'shared.db').as_posix()}")
    return sandbox_dir


@pytest.fixture()
def sandbox_app(sandbox_env: Path) -> Generator[FastAPI, None, None]:
    app = create_app()
    with TestClient(app, base_url=BASE):
        yield app


def _client(app: FastAPI, **kwargs) -> TestClient:  # type: ignore[no-untyped-def]
    return TestClient(app, base_url=BASE, **kwargs)


def _start(client: TestClient) -> str:
    resp = client.get("/api/sandbox/session")
    assert resp.status_code == 200, resp.text
    token = client.cookies.get(COOKIE_NAME)
    assert token
    return token


def _sandbox_files(directory: Path) -> list[str]:
    return sorted(n for n in os.listdir(directory) if not n.startswith("_template"))


def _lots_balanced(client: TestClient) -> list[dict]:
    lots = client.get("/api/inventory/lots").json()
    for lot in lots:
        assert lot["verified_qty"] == lot["available_qty"] + lot["reserved_qty"] + lot["distributed_qty"]
        assert min(lot["available_qty"], lot["reserved_qty"], lot["distributed_qty"]) >= 0
    return lots


@pytest.fixture()
def manager(tmp_path: Path) -> Generator[SandboxManager, None, None]:
    mgr = SandboxManager(
        tmp_path / "mgr",
        max_sessions=5,
        idle_ttl_seconds=3600,
        max_age_seconds=6 * 3600,
        evict_idle_after_seconds=900,
        seed=seed_public_demo_data,
    )
    mgr.start()
    try:
        yield mgr
    finally:
        mgr.close()


def _middleware(manager: SandboxManager, app, **overrides) -> SandboxMiddleware:  # type: ignore[no-untyped-def]
    kwargs = dict(
        manager=manager,
        api_prefix="/api",
        max_body_bytes=1024,
        writes_per_minute=1000,
        requests_per_minute_per_ip=1000,
        new_sessions_per_hour_per_ip=1000,
        cookie_secure=True,
        cookie_max_age=3600,
    )
    kwargs.update(overrides)
    return SandboxMiddleware(app, **kwargs)


def _scope(method: str, path: str, headers: dict[str, str], client: str = "203.0.113.9") -> dict:
    return {
        "type": "http",
        "method": method,
        "path": path,
        "scheme": "https",
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
        "client": (client, 40000),
    }


class _Recorder:
    def __init__(self) -> None:
        self.messages: list[dict] = []

    async def __call__(self, message: dict) -> None:
        self.messages.append(message)

    @property
    def status(self) -> int | None:
        for m in self.messages:
            if m["type"] == "http.response.start":
                return m["status"]
        return None


async def _ok(send) -> None:  # type: ignore[no-untyped-def]
    await send({"type": "http.response.start", "status": 200, "headers": []})
    await send({"type": "http.response.body", "body": b"ok"})


# ====================================================================== A. ASGI body handling
def test_replayed_receive_delegates_to_original_without_recursion(manager: SandboxManager) -> None:
    token, _ = manager.create()
    seen: list[dict] = []

    async def app(scope, receive, send):  # type: ignore[no-untyped-def]
        seen.append(await receive())
        seen.append(await receive())  # e.g. Starlette's disconnect listener
        seen.append(await receive())
        await _ok(send)

    original = [
        {"type": "http.request", "body": b'{"a":', "more_body": True},
        {"type": "http.request", "body": b"1}", "more_body": False},
        {"type": "http.disconnect"},
        {"type": "http.disconnect"},
    ]
    calls = {"n": 0}

    async def receive():  # type: ignore[no-untyped-def]
        calls["n"] += 1
        return original.pop(0)

    mw = _middleware(manager, app)
    send = _Recorder()
    scope = _scope("POST", "/api/requests", {"host": "testserver", "origin": BASE, "cookie": f"{COOKIE_NAME}={token}"})
    asyncio.run(mw(scope, receive, send))
    assert send.status == 200
    assert seen[0] == {"type": "http.request", "body": b'{"a":1}', "more_body": False}
    assert seen[1] == {"type": "http.disconnect"} and seen[2] == {"type": "http.disconnect"}
    assert calls["n"] == 4  # two body chunks, then the real callable for each later call


def test_disconnect_while_buffering_does_not_run_handler(manager: SandboxManager) -> None:
    token, _ = manager.create()
    ran = {"app": False}

    async def app(scope, receive, send):  # type: ignore[no-untyped-def]
        ran["app"] = True
        await _ok(send)

    messages = [{"type": "http.request", "body": b"{", "more_body": True}, {"type": "http.disconnect"}]

    async def receive():  # type: ignore[no-untyped-def]
        return messages.pop(0)

    send = _Recorder()
    scope = _scope("POST", "/api/requests", {"host": "testserver", "origin": BASE, "cookie": f"{COOKIE_NAME}={token}"})
    asyncio.run(_middleware(manager, app)(scope, receive, send))
    assert ran["app"] is False
    assert send.messages == []  # nothing is sent to a client that has gone


def test_streamed_body_over_limit_without_content_length(manager: SandboxManager) -> None:
    token, _ = manager.create()

    async def app(scope, receive, send):  # type: ignore[no-untyped-def]
        raise AssertionError("handler must not run")

    chunks = [{"type": "http.request", "body": b"x" * 600, "more_body": True}] * 3

    async def receive():  # type: ignore[no-untyped-def]
        return chunks.pop(0)

    send = _Recorder()
    scope = _scope("POST", "/api/requests", {"host": "testserver", "origin": BASE, "cookie": f"{COOKIE_NAME}={token}"})
    asyncio.run(_middleware(manager, app)(scope, receive, send))
    assert send.status == 413


def test_slow_body_times_out(manager: SandboxManager) -> None:
    token, _ = manager.create()

    async def app(scope, receive, send):  # type: ignore[no-untyped-def]
        raise AssertionError("handler must not run")

    async def receive():  # type: ignore[no-untyped-def]
        await asyncio.sleep(5)
        return {"type": "http.request", "body": b"{}", "more_body": False}

    send = _Recorder()
    scope = _scope("POST", "/api/requests", {"host": "testserver", "origin": BASE, "cookie": f"{COOKIE_NAME}={token}"})
    start = time.monotonic()
    asyncio.run(_middleware(manager, app, body_timeout_seconds=0.2)(scope, receive, send))
    assert send.status == 408
    assert time.monotonic() - start < 3


def test_body_size_limit_still_enforced_end_to_end(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        big = dict(REQUEST_PAYLOAD, notes="x" * (settings.sandbox_max_body_bytes + 10))
        assert c.post("/api/requests", json=big, headers=SAME_ORIGIN).status_code == 413
        assert c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).status_code == 201


# ====================================================================== B. origins and proxies
@pytest.mark.parametrize(
    "value, expected",
    [
        ("https://Example.org", "https://example.org"),
        ("https://example.org:443", "https://example.org"),
        ("http://example.org:80/", "http://example.org"),
        ("http://localhost:5173", "http://localhost:5173"),
        ("https://[::1]:8443", "https://[::1]:8443"),
        ("null", None),
        ("", None),
        ("example.org", None),
        ("ftp://example.org", None),
        ("https://example.org/path", None),
        ("https://example.org?x=1", None),
        ("https://example.org#f", None),
        ("https://user:pw@example.org", None),
        ("https://example.org:abc", None),
        ("https://example.org:0", None),
        ("https://example.org:70000", None),
        ("https://*.onrender.com", "https://*.onrender.com"),  # never matches a real Origin
        ("https://exa mple.org", None),
    ],
)
def test_normalize_origin(value: str, expected: str | None) -> None:
    assert normalize_origin(value) == expected


def test_referer_origin_extraction() -> None:
    assert origin_of_url("https://testserver/request-relief?x=1") == "https://testserver"
    assert origin_of_url("https://evil.example/https://testserver") == "https://evil.example"
    assert origin_of_url("https://testserver.evil.example/") == "https://testserver.evil.example"
    assert origin_of_url("not a url") is None


@pytest.mark.parametrize(
    "headers",
    [
        {"Origin": "https://evil.example", "X-Forwarded-Host": "evil.example"},
        {"Origin": "https://evil.example", "X-Forwarded-Host": "evil.example, testserver"},
        {"Origin": "http://testserver"},  # wrong scheme
        {"Origin": "https://testserver:8443"},  # wrong port
        {"Origin": "https://testserver.evil.example"},
        {"Origin": "https://evil.example", "Referer": f"{BASE}/request-relief"},  # Origin wins
        {"Origin": "https://testserver/request-relief"},  # an Origin header never has a path
        {"Origin": "https://user@testserver"},
        {"Origin": ""},
        {"Origin": "null", "Referer": f"{BASE}/x"},
        {"Referer": "https://evil.example/https://testserver/"},
        {"Origin": BASE, "Sec-Fetch-Site": "cross-site"},
        {"Origin": BASE, "Sec-Fetch-Site": "same-site"},
    ],
)
def test_spoofed_or_malformed_origins_are_rejected(sandbox_app: FastAPI, headers: dict) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        resp = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=headers)
        assert resp.status_code == 403, headers
        assert resp.json()["detail"]["code"] == "SANDBOX_CROSS_ORIGIN_BLOCKED"
        assert len(c.get("/api/requests").json()) == 3


def test_same_origin_with_fetch_metadata_is_accepted(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        resp = c.post(
            "/api/requests",
            json=REQUEST_PAYLOAD,
            headers={"Origin": "https://TESTSERVER:443", "Sec-Fetch-Site": "same-origin"},
        )
        assert resp.status_code == 201


def test_explicit_allowed_origins_are_exclusive(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_allowed_origins", ["https://demo.example.org"])
    app = create_app()
    with _client(app), _client(app) as c:
        _start(c)
        # The request's own Host is no longer trusted once an explicit list is configured.
        assert c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).status_code == 403
        assert (
            c.post("/api/requests", json=REQUEST_PAYLOAD, headers={"Origin": "http://localhost:5173"}).status_code
            == 403
        )
        ok = c.post("/api/requests", json=REQUEST_PAYLOAD, headers={"Origin": "https://demo.example.org"})
        assert ok.status_code == 201


def test_allowed_origins_setting_parsing_and_validation() -> None:
    s = Settings(sandbox_allowed_origins="https://a.example.org, https://B.example.org:443/")
    assert s.sandbox_allowed_origins == ["https://a.example.org", "https://b.example.org"]
    s = Settings(sandbox_allowed_origins='["http://localhost:5173"]')
    assert s.sandbox_allowed_origins == ["http://localhost:5173"]
    for bad in ("https://a.example.org/path", "null", "a.example.org", "https://u@a.example.org"):
        with pytest.raises(ValidationError):
            Settings(sandbox_allowed_origins=bad)
    with pytest.raises(ValidationError):
        Settings(sandbox_client_ip_source="x_real_ip")


def test_allowed_origins_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SANDBOX_ALLOWED_ORIGINS", "https://blanket-run-demo.onrender.com")
    assert Settings().sandbox_allowed_origins == ["https://blanket-run-demo.onrender.com"]


def _spoofed_creations(app: FastAPI, count: int, header_for) -> list[int]:  # type: ignore[no-untyped-def]
    codes = []
    for i in range(count):
        c = _client(app)  # no lifespan: the outer client already started the app
        try:
            codes.append(c.get("/api/sandbox/session", headers=header_for(i)).status_code)
        finally:
            c.close()
    return codes


def test_forwarded_for_is_ignored_in_peer_mode(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_new_sessions_per_hour_per_ip", 2)
    app = create_app()
    with _client(app):
        codes = _spoofed_creations(app, 4, lambda i: {"X-Forwarded-For": f"198.51.100.{i}"})
    assert codes == [200, 200, 429, 429]


def test_rightmost_forwarded_mode_resists_client_supplied_entries(
    sandbox_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "sandbox_new_sessions_per_hour_per_ip", 2)
    monkeypatch.setattr(settings, "sandbox_client_ip_source", "forwarded_rightmost")
    monkeypatch.setattr(settings, "sandbox_trusted_proxy_hops", 1)
    app = create_app()
    with _client(app):
        # The proxy appends the real address (203.0.113.50) after whatever the client sent.
        codes = _spoofed_creations(
            app, 4, lambda i: {"X-Forwarded-For": f"198.51.100.{i}, 203.0.113.50"}
        )
        assert codes == [200, 200, 429, 429]
        other = _spoofed_creations(app, 1, lambda i: {"X-Forwarded-For": "203.0.113.51"})
        assert other == [200]


def test_forwarded_first_mode_uses_first_entry_and_global_cap_backstops(
    sandbox_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "sandbox_client_ip_source", "forwarded_first")
    monkeypatch.setattr(settings, "sandbox_new_sessions_per_hour_per_ip", 1)
    monkeypatch.setattr(settings, "sandbox_new_sessions_per_hour_global", 3)
    app = create_app()
    with _client(app):
        same = _spoofed_creations(app, 2, lambda i: {"X-Forwarded-For": "203.0.113.7, 10.0.0.1"})
        assert same == [200, 429]
        # Even if a proxy failed to overwrite the header, the global hourly cap still holds.
        rotating = _spoofed_creations(app, 4, lambda i: {"X-Forwarded-For": f"198.51.100.{i}"})
        assert rotating == [200, 200, 429, 429]
        assert app.state.sandbox_manager.active_count == 3


def test_garbage_forwarded_header_falls_back_to_peer(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_client_ip_source", "forwarded_first")
    monkeypatch.setattr(settings, "sandbox_new_sessions_per_hour_per_ip", 1)
    app = create_app()
    with _client(app):
        codes = _spoofed_creations(app, 2, lambda i: {"X-Forwarded-For": f"not-an-ip-{i}"})
    assert codes == [200, 429]


def test_client_bucket_normalisation() -> None:
    assert client_bucket("203.0.113.7") == "203.0.113.7"
    assert client_bucket("203.0.113.7:5000") == "203.0.113.7"
    assert client_bucket("2001:db8:1:2:3:4:5:6") == "2001:db8:1:2::/64"
    assert client_bucket("[2001:db8:1:2::9]:443") == "2001:db8:1:2::/64"
    assert client_bucket("::ffff:203.0.113.7") == "203.0.113.7"
    assert client_bucket("evil") is None and client_bucket("") is None


# ====================================================================== C. sessions
def test_data_routes_never_create_sessions(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    manager = sandbox_app.state.sandbox_manager
    with _client(sandbox_app) as c:
        for path in ("/api/requests", "/api/inventory/lots", "/api/recommendations", "/api/sandbox/reset"):
            resp = c.get(path)
            assert resp.status_code in (401, 405), path
            if resp.status_code == 401:
                assert resp.json()["detail"]["code"] == "SANDBOX_SESSION_EXPIRED"
        assert manager.active_count == 0
        assert _sandbox_files(sandbox_env) == []


def test_parallel_reads_after_expiry_do_not_multiply_sandboxes(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    manager = sandbox_app.state.sandbox_manager
    with _client(sandbox_app) as c:
        _start(c)
        real = time.monotonic
        manager._clock = lambda: real() + settings.sandbox_idle_ttl_seconds + 5
        with ThreadPoolExecutor(max_workers=6) as pool:
            codes = list(pool.map(lambda _: c.get("/api/requests").status_code, range(6)))
        assert codes == [401] * 6
        assert manager.active_count == 0
        _start(c)  # the frontend's single-promise initialisation creates exactly one
        assert manager.active_count == 1
        assert len(_sandbox_files(sandbox_env)) == 1


def test_concurrent_first_time_creation_respects_capacity(manager: SandboxManager) -> None:
    barrier = threading.Barrier(12)

    def create() -> str:
        barrier.wait()
        try:
            manager.create()
            return "ok"
        except SandboxCapacityError:
            return "full"

    with ThreadPoolExecutor(max_workers=12) as pool:
        results = list(pool.map(lambda _: create(), range(12)))
    assert results.count("ok") == 5 and results.count("full") == 7
    assert manager.active_count == 5
    assert manager._pending == 0
    assert len(_sandbox_files(manager.base_dir)) == 5


def test_concurrent_first_visits_over_http(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_max_sessions", 3)
    app = create_app()
    with _client(app):
        clients = [_client(app) for _ in range(8)]
        with ThreadPoolExecutor(max_workers=8) as pool:
            codes = list(pool.map(lambda c: c.get("/api/sandbox/session").status_code, clients))
        assert sorted(codes) == [200, 200, 200, 503, 503, 503, 503, 503]
        assert app.state.sandbox_manager.active_count == 3
        assert len(_sandbox_files(sandbox_env)) == 3
        tokens = {c.cookies.get(COOKIE_NAME) for c in clients} - {None}
        assert len(tokens) == 3
        for c in clients:
            c.close()


def test_expiry_while_request_active_defers_deletion(manager: SandboxManager) -> None:
    token, handle = manager.create()
    assert handle.lock.acquire()  # an in-flight request holds the sandbox
    try:
        real = time.monotonic
        manager._clock = lambda: real() + 3600 + 5
        assert manager.lookup(token) is None  # expired: unregistered immediately
        assert handle.deleted and not handle.destroyed
        assert handle.path.exists()  # but the busy request's database is not deleted under it
        with handle.session_factory() as db:  # the in-flight request can still finish
            assert db.execute(__import__("sqlalchemy").text("SELECT 1")).scalar() == 1
    finally:
        handle.lock.release()
    manager.finish(handle)
    assert handle.destroyed
    assert not handle.path.exists()


def test_retire_and_finish_are_idempotent(manager: SandboxManager) -> None:
    _, handle = manager.create()
    manager.retire(handle)
    manager.retire(handle)
    manager.finish(handle)
    assert handle.destroyed and manager.active_count == 0
    assert _sandbox_files(manager.base_dir) == []


def test_eviction_skips_busy_sandbox(tmp_path: Path) -> None:
    clock = {"t": 1000.0}
    mgr = SandboxManager(
        tmp_path / "evict",
        max_sessions=2,
        idle_ttl_seconds=3600,
        max_age_seconds=6 * 3600,
        evict_idle_after_seconds=60,
        seed=seed_public_demo_data,
        clock=lambda: clock["t"],
    )
    mgr.start()
    try:
        _, oldest = mgr.create()
        clock["t"] += 1
        _, second = mgr.create()
        clock["t"] += 120  # both idle long enough to be evicted
        assert oldest.lock.acquire()  # ...but the oldest is serving a request
        try:
            mgr.create()
            assert second.deleted and second.destroyed
            assert not oldest.deleted and oldest.path.exists()
        finally:
            oldest.lock.release()
    finally:
        mgr.close()


def test_eviction_never_touches_active_sandboxes(tmp_path: Path) -> None:
    mgr = SandboxManager(
        tmp_path / "busy",
        max_sessions=1,
        idle_ttl_seconds=3600,
        max_age_seconds=6 * 3600,
        evict_idle_after_seconds=60,
        seed=seed_public_demo_data,
    )
    mgr.start()
    try:
        _, handle = mgr.create()
        with pytest.raises(SandboxCapacityError):
            mgr.create()  # recently used: not evictable
        assert not handle.deleted
    finally:
        mgr.close()


def test_failed_initialisation_releases_capacity_and_files(
    manager: SandboxManager, monkeypatch: pytest.MonkeyPatch
) -> None:
    original = manager._copy_template

    def broken(dest: Path) -> None:
        dest.write_bytes(b"partial")
        raise OSError("disk full")

    monkeypatch.setattr(manager, "_copy_template", broken)
    for _ in range(7):  # more attempts than capacity: no slot may leak
        with pytest.raises(OSError):
            manager.create()
    assert manager._pending == 0 and manager.active_count == 0
    assert _sandbox_files(manager.base_dir) == []
    monkeypatch.setattr(manager, "_copy_template", original)
    manager.create()
    assert manager.active_count == 1


def test_failed_reset_retires_the_sandbox(manager: SandboxManager, monkeypatch: pytest.MonkeyPatch) -> None:
    token, handle = manager.create()

    def broken(dest: Path) -> None:
        raise OSError("disk full")

    monkeypatch.setattr(manager, "_copy_template", broken)
    with handle.lock:
        with pytest.raises(OSError):
            manager.reset(handle)
    assert handle.deleted and manager.lookup(token) is None
    assert _sandbox_files(manager.base_dir) == []


def test_sweep_removes_orphaned_files_only(manager: SandboxManager) -> None:
    _, live = manager.create()
    orphan = manager.base_dir / f"{'b' * 64}.sqlite3-wal"
    orphan.write_bytes(b"x")
    foreign = manager.base_dir / "keep-me.txt"
    foreign.write_text("not ours")
    manager.sweep(force=True)
    assert not orphan.exists()
    assert foreign.exists() and live.path.exists()


def test_reset_during_active_request_waits_or_reports_busy(
    sandbox_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "sandbox_lock_timeout_seconds", 0.2)
    app = create_app()
    with _client(app), _client(app) as c:
        _start(c)
        handle = next(iter(app.state.sandbox_manager._registry.values()))
        assert handle.lock.acquire()  # simulate a long-running database operation
        try:
            busy = c.post("/api/sandbox/reset", headers=SAME_ORIGIN)
            assert busy.status_code == 503
            assert busy.json()["detail"]["code"] == "SANDBOX_BUSY"
            assert handle.path.exists() and not handle.deleted
        finally:
            handle.lock.release()
        assert c.post("/api/sandbox/reset", headers=SAME_ORIGIN).status_code == 200
        assert len(c.get("/api/requests").json()) == 3


def test_concurrent_reset_and_writes_keep_sandbox_consistent(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)

        def act(i: int) -> int:
            if i % 3 == 0:
                return c.post("/api/sandbox/reset", headers=SAME_ORIGIN).status_code
            return c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).status_code

        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(pool.map(act, range(12)))
        assert set(codes) <= {200, 201, 429, 503}
        listed = c.get("/api/requests")
        assert listed.status_code == 200 and len(listed.json()) >= 3
        _lots_balanced(c)


def test_session_token_not_in_body_or_logs(sandbox_app: FastAPI, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    with _client(sandbox_app) as c:
        resp = c.get("/api/sandbox/session")
        token = c.cookies.get(COOKIE_NAME)
        assert token and token not in resp.text
        c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        c.post("/api/sandbox/reset", headers=SAME_ORIGIN)
    assert token not in caplog.text
    from backend.app.sandbox.manager import hash_token

    assert hash_token(token) not in caplog.text


def test_cross_site_context_cannot_start_a_session(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        resp = c.get("/api/sandbox/session", headers={"Sec-Fetch-Site": "cross-site"})
        assert resp.status_code == 403
        assert COOKIE_NAME not in c.cookies
        assert sandbox_app.state.sandbox_manager.active_count == 0
        assert c.get("/api/sandbox/session", headers={"Sec-Fetch-Site": "same-origin"}).status_code == 200


def test_expired_cookie_is_cleared_and_session_endpoint_replaces_it(sandbox_app: FastAPI) -> None:
    manager = sandbox_app.state.sandbox_manager
    with _client(sandbox_app) as c:
        old = _start(c)
        manager.retire(next(iter(manager._registry.values())))
        resp = c.get("/api/requests")
        assert resp.status_code == 401
        assert "Max-Age=0" in resp.headers["set-cookie"]
        new = _start(c)
        assert new != old


def test_two_independent_sessions_full_isolation(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as a, _client(sandbox_app) as b:
        _start(a), _start(b)
        don = a.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN).json()
        # B cannot see, change or verify A's donation, even with A's numeric id.
        assert b.get(f"/api/donations/{don['id']}").status_code == 404
        assert (
            b.patch(f"/api/donations/{don['id']}/status", json={"status": "received"}, headers=SAME_ORIGIN).status_code
            == 404
        )
    # A well-formed but unissued token reaches no sandbox.
    forged = _client(sandbox_app, cookies={COOKIE_NAME: "A" * 43})
    try:
        assert forged.get("/api/requests").status_code == 401
    finally:
        forged.close()


# ====================================================================== D. resource limits
def test_per_session_queue_limits_parallelism_and_admission(manager: SandboxManager) -> None:
    token, _ = manager.create()

    async def run() -> tuple[list[int], int]:
        gate = asyncio.Event()
        running = {"now": 0, "max": 0}

        async def app(scope, receive, send):  # type: ignore[no-untyped-def]
            running["now"] += 1
            running["max"] = max(running["max"], running["now"])
            await gate.wait()
            running["now"] -= 1
            await _ok(send)

        mw = _middleware(manager, app, max_concurrent_per_session=3, max_concurrent_per_ip=50)
        recorders = [_Recorder() for _ in range(5)]

        async def receive():  # type: ignore[no-untyped-def]
            await asyncio.sleep(10)
            return {"type": "http.disconnect"}

        headers = {"host": "testserver", "cookie": f"{COOKIE_NAME}={token}"}
        tasks = [asyncio.create_task(mw(_scope("GET", "/api/requests", headers), receive, r)) for r in recorders]
        await asyncio.sleep(0.05)
        gate.set()
        await asyncio.gather(*tasks)
        assert len(mw.session_gate) == 0 and len(mw.ip_inflight) == 0  # nothing leaks
        return sorted(r.status for r in recorders), running["max"]

    statuses, max_parallel = asyncio.run(run())
    assert statuses == [200, 200, 200, 429, 429]  # 3 admitted (queued), 2 refused
    assert max_parallel == 2  # never more than two handlers per sandbox at once


def test_queued_request_times_out_as_busy(manager: SandboxManager) -> None:
    token, _ = manager.create()

    async def run() -> list[int]:
        gate = asyncio.Event()

        async def app(scope, receive, send):  # type: ignore[no-untyped-def]
            await gate.wait()
            await _ok(send)

        mw = _middleware(manager, app, queue_timeout_seconds=0.2)
        recorders = [_Recorder() for _ in range(3)]

        async def receive():  # type: ignore[no-untyped-def]
            await asyncio.sleep(10)
            return {"type": "http.disconnect"}

        headers = {"host": "testserver", "cookie": f"{COOKIE_NAME}={token}"}
        tasks = [asyncio.create_task(mw(_scope("GET", "/api/requests", headers), receive, r)) for r in recorders]
        await asyncio.sleep(0.5)
        gate.set()
        await asyncio.gather(*tasks)
        return sorted(r.status for r in recorders)

    assert asyncio.run(run()) == [200, 200, 503]


def test_dashboard_sized_parallel_reads_all_succeed(sandbox_app: FastAPI) -> None:
    """Regression: the coordinator dashboard issues ~8 parallel reads on load."""
    paths = ["/api/requests", "/api/donations", "/api/distributions", "/api/allocations",
             "/api/requests", "/api/inventory", "/api/distributions", "/api/allocations"]
    with _client(sandbox_app) as c:
        _start(c)
        with ThreadPoolExecutor(max_workers=8) as pool:
            codes = list(pool.map(lambda p: c.get(p).status_code, paths * 2))
        assert codes == [200] * 16


def test_per_client_concurrency_cap_applies_before_body_read(manager: SandboxManager) -> None:
    token, _ = manager.create()

    async def run() -> list[int]:
        gate = asyncio.Event()

        async def app(scope, receive, send):  # type: ignore[no-untyped-def]
            await _ok(send)

        async def slow_receive():  # type: ignore[no-untyped-def]
            await gate.wait()
            return {"type": "http.request", "body": b"{}", "more_body": False}

        mw = _middleware(manager, app, max_concurrent_per_ip=2, max_concurrent_per_session=50)
        recorders = [_Recorder() for _ in range(3)]
        headers = {"host": "testserver", "origin": BASE, "cookie": f"{COOKIE_NAME}={token}"}
        tasks = [asyncio.create_task(mw(_scope("POST", "/api/requests", headers), slow_receive, r)) for r in recorders]
        await asyncio.sleep(0.05)
        gate.set()
        await asyncio.gather(*tasks)
        assert len(mw.ip_inflight) == 0 and len(mw.session_gate) == 0  # counters drained
        return sorted(r.status for r in recorders)

    assert asyncio.run(run()) == [200, 200, 429]


def test_rate_limiter_memory_is_bounded() -> None:
    limiter = FixedWindowLimiter(5, 60.0, max_keys=100)
    for i in range(5000):
        limiter.hit(f"198.51.{i // 256}.{i % 256}")
    assert len(limiter) == 100


def test_capacity_exhaustion_is_graceful(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_max_sessions", 1)
    app = create_app()
    with _client(app), _client(app) as a, _client(app) as b:
        _start(a)
        full = b.get("/api/sandbox/session")
        assert full.status_code == 503 and full.headers["Retry-After"] == "120"
        assert full.headers["Cache-Control"] == "no-store"
        assert a.get("/api/requests").status_code == 200  # existing visitors keep working


def test_record_limit_applies_per_session(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_max_donations", 5)  # seed has 4
    app = create_app()
    with _client(app), _client(app) as a, _client(app) as b:
        _start(a), _start(b)
        assert a.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN).status_code == 201
        assert a.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN).status_code == 429
        assert b.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN).status_code == 201


# ====================================================================== F. headers
def test_api_responses_are_not_cacheable(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        first = c.get("/api/sandbox/session")
        assert first.headers["Cache-Control"] == "no-store"
        assert "Cookie" in first.headers["Vary"]
        for resp in (
            c.get("/api/requests"),
            c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN),
            c.post("/api/requests", json=REQUEST_PAYLOAD, headers={"Origin": "https://evil.example"}),
            c.get("/api/nope"),
        ):
            assert resp.headers["Cache-Control"] == "no-store"


def test_security_headers_on_api_spa_and_docs(
    sandbox_env: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<div id='root'></div>")
    monkeypatch.setattr(settings, "frontend_dist_dir", str(dist))
    app = create_app()
    with _client(app) as c:
        for path in ("/", "/coordinator/donations", "/api/health", "/api/sandbox/session"):
            resp = c.get(path)
            assert resp.headers["X-Content-Type-Options"] == "nosniff", path
            assert resp.headers["X-Frame-Options"] == "DENY"
            assert resp.headers["Referrer-Policy"] == "same-origin"
            assert "frame-ancestors 'none'" in resp.headers["Content-Security-Policy"]
            assert "script-src 'self'" in resp.headers["Content-Security-Policy"]
            assert resp.headers["Strict-Transport-Security"].startswith("max-age=")
        docs = c.get("/docs")
        assert docs.status_code == 200
        assert "Content-Security-Policy" not in docs.headers  # Swagger UI loads CDN assets
        assert docs.headers["X-Frame-Options"] == "DENY"


def test_cookie_attributes_preserved(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        cookie = c.get("/api/sandbox/session").headers["set-cookie"]
        for attr in ("HttpOnly", "SameSite=Strict", "Secure", "Path=/api", "Max-Age="):
            assert attr in cookie


def test_local_and_read_only_modes_have_no_sandbox_headers(monkeypatch: pytest.MonkeyPatch) -> None:
    app = create_app()  # default local mode
    with TestClient(app) as c:
        resp = c.get("/api/health")
        assert "Content-Security-Policy" not in resp.headers
    monkeypatch.setattr(settings, "public_demo_mode", True)
    app = create_app()
    with TestClient(app) as c:
        resp = c.get("/api/health")
        assert "Content-Security-Policy" not in resp.headers
        assert c.post("/api/requests", json=REQUEST_PAYLOAD).status_code == 403


# ====================================================================== E. inventory integrity
def _verified_donation(c: TestClient, qty: int) -> None:
    don = c.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN).json()
    assert c.patch(f"/api/donations/{don['id']}/status", json={"status": "received"}, headers=SAME_ORIGIN).status_code == 200
    resp = c.patch(
        f"/api/donations/{don['id']}/status",
        json={"status": "verified", "verified_items": [{"item_type": "thermal_wear", "quantity_verified": qty}]},
        headers=SAME_ORIGIN,
    )
    assert resp.status_code == 200, resp.text


def test_concurrent_competing_approvals_never_oversubscribe(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_writes_per_minute", 1000)
    app = create_app()
    with _client(app), _client(app) as c:
        _start(c)
        _verified_donation(c, 9)
        req_ids = [
            c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).json()["id"] for _ in range(3)
        ]
        gen = c.post("/api/recommendations/generate", json={"request_ids": req_ids}, headers=SAME_ORIGIN).json()
        recs = [r for r in gen["recommendations"] if r["request_id"] in req_ids]
        assert recs and all(r["source"] == "ai_disabled" for r in recs)
        before = next(l for l in _lots_balanced(c) if l["item_type"] == "thermal_wear")
        assert before["reserved_qty"] == 0  # generation reserves nothing

        with ThreadPoolExecutor(max_workers=6) as pool:
            responses = list(
                pool.map(
                    lambda rec: c.post(f"/api/recommendations/{rec['id']}/approve", json={}, headers=SAME_ORIGIN),
                    recs + recs,  # every recommendation approved twice, concurrently
                )
            )
        codes = [r.status_code for r in responses]
        assert set(codes) <= {200, 409, 422, 503}
        for r in responses:
            if r.status_code != 200:
                assert r.json()["detail"]["code"]  # structured refusal, never a crash
        lot = next(l for l in _lots_balanced(c) if l["item_type"] == "thermal_wear")
        assert lot["verified_qty"] == 9
        assert lot["reserved_qty"] <= 9 and lot["available_qty"] >= 0
        plans = c.get("/api/allocations").json()
        assert len({p["recommendation_id"] for p in plans if "recommendation_id" in p}) == len(
            [p for p in plans if "recommendation_id" in p]
        )  # never two plans for one recommendation
        assert codes.count(200) == len([p for p in plans if p.get("recommendation_id") in {r["id"] for r in recs}])


def test_concurrent_delivery_counts_stock_once(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        _verified_donation(c, 9)
        req_id = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).json()["id"]
        gen = c.post("/api/recommendations/generate", json={"request_ids": [req_id]}, headers=SAME_ORIGIN).json()
        rec = next(r for r in gen["recommendations"] if r["request_id"] == req_id)
        plan_id = c.post(f"/api/recommendations/{rec['id']}/approve", json={}, headers=SAME_ORIGIN).json()["id"]
        dist_id = c.post(
            "/api/distributions", json={"allocation_plan_id": plan_id, "carrier_label": "Demo van"}, headers=SAME_ORIGIN
        ).json()["id"]
        assert c.patch(f"/api/distributions/{dist_id}/status", json={"status": "in_transit"}, headers=SAME_ORIGIN).status_code == 200
        with ThreadPoolExecutor(max_workers=3) as pool:
            codes = list(
                pool.map(
                    lambda _: c.patch(
                        f"/api/distributions/{dist_id}/status", json={"status": "delivered"}, headers=SAME_ORIGIN
                    ).status_code,
                    range(3),
                )
            )
        assert codes.count(200) == 1
        lot = next(l for l in _lots_balanced(c) if l["item_type"] == "thermal_wear")
        assert (lot["distributed_qty"], lot["reserved_qty"]) == (6, 0)
        back = c.patch(f"/api/distributions/{dist_id}/status", json={"status": "in_transit"}, headers=SAME_ORIGIN)
        assert back.status_code in (409, 422)
        assert next(l for l in _lots_balanced(c) if l["item_type"] == "thermal_wear")["distributed_qty"] == 6


def test_shared_database_is_never_used(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
    assert not (sandbox_env.parent / "shared.db").exists()
    assert SCOPE_KEY == "blanket_run_sandbox"
