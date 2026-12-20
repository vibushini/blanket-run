"""Per-visitor sandbox databases for the interactive public demo (PUBLIC_SANDBOX_MODE=true).

Design
------
* A synthetic *template* SQLite database is created once at startup and seeded through the
  existing service layer (``seed_public_demo_data``).
* Every visitor gets a server-generated 256-bit token (``secrets.token_urlsafe(32)``) in an
  HttpOnly cookie. The token itself never touches the filesystem or the logs: the sandbox file
  name is ``sha256(token)`` in hex, so no client-controlled text ever becomes a path.
* A sandbox is an independent copy of the template, opened with ``NullPool`` (no idle
  connections or file handles kept between requests) and the same SQLite pragmas as the
  local application (foreign keys, WAL, busy timeout). All existing services, transactions
  and inventory invariants run unchanged against that copy.
* Only tokens that are in the in-memory registry are honoured. After a restart the registry and
  the sandbox directory are empty, so old cookies simply receive a fresh sandbox.
* Expiry and cleanup happen opportunistically (no background threads): idle TTL, absolute
  maximum age, a hard cap on active sandboxes and least-recently-used eviction of idle ones.
* Concurrency rules: a sandbox's files are only ever deleted by a thread that holds its
  ``lock`` (the same lock every request holds while it uses the database). A sandbox retired
  while a request is using it is unregistered and marked ``deleted`` at once, and the files are
  removed by whichever thread next holds the lock (normally the busy request, as it finishes).
  Capacity is reserved atomically before the template copy starts, so concurrent first visits
  can never exceed ``max_sessions``, and a failed copy releases its slot and its files.
"""

from __future__ import annotations

import hashlib
import logging
import os
import re
import secrets
import sqlite3
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import NullPool

from backend.app.db.session import _configure_sqlite_pragmas, init_db

logger = logging.getLogger(__name__)

TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{43}$")
_TEMPLATE_NAME = "_template.sqlite3"
_SANDBOX_SUFFIX = ".sqlite3"
_OWN_FILE = re.compile(r"^(?:_template|[0-9a-f]{64})\.sqlite3(?:-wal|-shm|-journal)?$")


class SandboxCapacityError(Exception):
    """Raised when the maximum number of active sandboxes is in use."""


@dataclass(eq=False)
class SandboxHandle:
    key: str  # sha256(token) hex - safe to use as a file name; never the token itself
    path: Path
    engine: Engine
    session_factory: sessionmaker[Session]
    created_at: float
    last_seen: float
    lock: threading.Lock = field(default_factory=threading.Lock)
    deleted: bool = False
    destroyed: bool = False  # files removed; only changed while ``lock`` is held

    def storage_bytes(self) -> int:
        total = 0
        for suffix in ("", "-wal", "-shm", "-journal"):
            try:
                total += os.path.getsize(f"{self.path}{suffix}")
            except OSError:
                pass
        return total


def _make_engine(path: Path) -> Engine:
    engine = create_engine(
        f"sqlite:///{path.as_posix()}",
        connect_args={"check_same_thread": False},
        poolclass=NullPool,
        future=True,
    )
    event.listen(engine, "connect", _configure_sqlite_pragmas)
    return engine


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("ascii")).hexdigest()


class SandboxManager:
    def __init__(
        self,
        base_dir: str | Path,
        *,
        max_sessions: int,
        idle_ttl_seconds: int,
        max_age_seconds: int,
        evict_idle_after_seconds: int,
        seed: Callable[[Session], object],
        clock: Callable[[], float] = time.monotonic,
        sweep_interval_seconds: float = 60.0,
    ) -> None:
        self.base_dir = Path(base_dir)
        self.max_sessions = max_sessions
        self.idle_ttl = idle_ttl_seconds
        self.max_age = max_age_seconds
        self.evict_idle_after = evict_idle_after_seconds
        self._seed = seed
        self._clock = clock
        self._sweep_interval = sweep_interval_seconds
        self._last_sweep = 0.0
        self._registry: dict[str, SandboxHandle] = {}
        self._registry_lock = threading.Lock()
        self._pending = 0  # capacity reserved by creations that are still copying the template
        self._template: Path | None = None

    # ---------- lifecycle ----------
    def start(self) -> None:
        """Create an empty private sandbox directory and build the seeded template."""
        self.base_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
        # Remove only sandbox files left by a previous run; never anything else in the directory.
        for stale in self.base_dir.iterdir():
            if stale.is_file() and _OWN_FILE.fullmatch(stale.name):
                stale.unlink()
        template = self.base_dir / _TEMPLATE_NAME
        engine = _make_engine(template)
        try:
            init_db(engine_override=engine)
            factory = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)
            with factory() as db:
                self._seed(db)
        finally:
            engine.dispose()
        self._template = template
        logger.info("Sandbox template ready (%d bytes).", template.stat().st_size)

    def close(self) -> None:
        with self._registry_lock:
            handles = list(self._registry.values())
            self._registry.clear()
            for handle in handles:
                handle.deleted = True
        for handle in handles:
            if handle.lock.acquire(timeout=5.0):
                try:
                    self._destroy_locked(handle)
                finally:
                    handle.lock.release()

    @property
    def active_count(self) -> int:
        with self._registry_lock:
            return len(self._registry)

    # ---------- session operations ----------
    def _expired(self, handle: SandboxHandle, now: float) -> bool:
        return now - handle.last_seen > self.idle_ttl or now - handle.created_at > self.max_age

    def lookup(self, token: str | None) -> SandboxHandle | None:
        """Return the live sandbox for a well-formed token, or None (unknown/expired/invalid)."""
        if not token or not TOKEN_PATTERN.fullmatch(token):
            return None
        key = hash_token(token)
        now = self._clock()
        with self._registry_lock:
            handle = self._registry.get(key)
            if handle is None or handle.deleted:
                return None
            if self._expired(handle, now):
                self._registry.pop(key, None)
                handle.deleted = True
                expired = handle
            else:
                handle.last_seen = now
                return handle
        # Never delete files under a request that is still using them; see finish().
        self._destroy_if_idle(expired)
        return None

    def create(self) -> tuple[str, SandboxHandle]:
        """Create a new sandbox from the template. Raises SandboxCapacityError when full."""
        if self._template is None:
            raise RuntimeError("SandboxManager.start() has not been called.")
        self.sweep(force=True)
        victim: SandboxHandle | None = None
        with self._registry_lock:
            if len(self._registry) + self._pending >= self.max_sessions:
                victim = self._claim_idle_victim()
                if victim is None:
                    raise SandboxCapacityError()
            self._pending += 1  # reserve the slot before the (slow) template copy
        if victim is not None:
            try:
                self._destroy_locked(victim)
            finally:
                victim.lock.release()
            logger.info("Evicted least-recently-used idle sandbox to make room.")

        registered = False
        token = secrets.token_urlsafe(32)
        key = hash_token(token)
        path = self.base_dir / f"{key}{_SANDBOX_SUFFIX}"
        engine: Engine | None = None
        try:
            self._copy_template(path)
            engine = _make_engine(path)
            now = self._clock()
            handle = SandboxHandle(
                key=key,
                path=path,
                engine=engine,
                session_factory=sessionmaker(
                    bind=engine, autoflush=False, autocommit=False, expire_on_commit=False
                ),
                created_at=now,
                last_seen=now,
            )
            with self._registry_lock:
                self._pending -= 1
                self._registry[key] = handle
                registered = True
                active = len(self._registry)
        finally:
            if not registered:
                with self._registry_lock:
                    self._pending -= 1
                if engine is not None:
                    engine.dispose()
                self._remove_files(path)
        logger.info("Sandbox created (active=%d).", active)
        return token, handle

    def _claim_idle_victim(self) -> SandboxHandle | None:
        """Unregister the least-recently-used idle sandbox whose lock is free (caller holds the
        registry lock). Returns it with its lock held, or None if no sandbox can be evicted."""
        now = self._clock()
        idle = sorted(
            (h for h in self._registry.values() if now - h.last_seen >= self.evict_idle_after),
            key=lambda h: h.last_seen,
        )
        for candidate in idle:
            if candidate.lock.acquire(blocking=False):
                self._registry.pop(candidate.key, None)
                candidate.deleted = True
                return candidate
        return None

    def reset(self, handle: SandboxHandle) -> None:
        """Restore one sandbox to the template. Caller must hold ``handle.lock``.

        If the copy fails the sandbox is retired rather than left half-written."""
        handle.engine.dispose()
        try:
            self._remove_files(handle.path, strict=True)
            self._copy_template(handle.path)
        except Exception:
            self.retire(handle, lock_held=True)
            raise

    def retire(self, handle: SandboxHandle, *, lock_held: bool = False) -> None:
        """Unregister a sandbox now and delete its files as soon as no request is using it."""
        with self._registry_lock:
            if self._registry.get(handle.key) is handle:
                self._registry.pop(handle.key, None)
            handle.deleted = True
        if lock_held:
            self._destroy_locked(handle)
        else:
            self._destroy_if_idle(handle)

    def finish(self, handle: SandboxHandle) -> None:
        """Called by a request after it released ``handle.lock``: completes a deferred delete."""
        if handle.deleted and not handle.destroyed:
            self._destroy_if_idle(handle)

    def sweep(self, force: bool = False) -> int:
        """Delete expired sandboxes. Throttled unless ``force``; never blocks on a busy one."""
        now = self._clock()
        if not force and now - self._last_sweep < self._sweep_interval:
            return 0
        self._last_sweep = now
        removed: list[SandboxHandle] = []
        with self._registry_lock:
            for key, handle in list(self._registry.items()):
                if self._expired(handle, now) and handle.lock.acquire(blocking=False):
                    handle.deleted = True  # still holding the lock: no request can be inside
                    self._registry.pop(key, None)
                    removed.append(handle)
        for handle in removed:
            try:
                self._destroy_locked(handle)
            finally:
                handle.lock.release()
        with self._registry_lock:
            # Under the registry lock with nothing pending, no creation can be writing a file.
            if self._pending == 0:
                self._remove_orphans({h.path.name for h in self._registry.values()})
        if removed:
            logger.info("Removed %d expired sandbox(es).", len(removed))
        return len(removed)

    # ---------- helpers ----------
    def _copy_template(self, dest: Path) -> None:
        assert self._template is not None
        src = sqlite3.connect(self._template)
        dst = sqlite3.connect(dest)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        os.chmod(dest, 0o600)

    def _destroy_if_idle(self, handle: SandboxHandle) -> None:
        if handle.lock.acquire(blocking=False):
            try:
                self._destroy_locked(handle)
            finally:
                handle.lock.release()
        # Otherwise a request still holds the lock; it calls finish() when it is done.

    def _destroy_locked(self, handle: SandboxHandle) -> None:
        """Dispose the engine and delete the files. Caller must hold ``handle.lock``."""
        handle.deleted = True
        if handle.destroyed:
            return
        handle.destroyed = True
        handle.engine.dispose()
        self._remove_files(handle.path)

    def _remove_orphans(self, live_names: set[str]) -> None:
        """Delete sandbox files that no registered sandbox owns (e.g. a delete that failed on
        Windows because a file was briefly open). Only names matching our own pattern."""
        for entry in self.base_dir.iterdir():
            name = entry.name
            if not _OWN_FILE.fullmatch(name) or name.startswith("_template"):
                continue
            base = name.split(_SANDBOX_SUFFIX, 1)[0] + _SANDBOX_SUFFIX
            if base in live_names or not entry.is_file():
                continue
            try:
                entry.unlink()
            except OSError:
                pass

    @staticmethod
    def _remove_files(path: Path, strict: bool = False) -> None:
        for suffix in ("", "-wal", "-shm", "-journal"):
            try:
                os.remove(f"{path}{suffix}")
            except FileNotFoundError:
                pass
            except OSError:
                # e.g. Windows refuses to delete a file that is still open. The periodic orphan
                # sweep retries later; a reset (strict) must not continue on a stale file.
                if strict:
                    raise
                logger.warning("Could not delete a sandbox file yet; will retry on sweep.")
