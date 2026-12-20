"""Database dependency used instead of ``get_db`` when PUBLIC_SANDBOX_MODE=true."""

from __future__ import annotations

from collections.abc import Generator

from fastapi import Request, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.core.config import settings
from backend.app.core.errors import DomainError
from backend.app.models.allocation import DistributionRecord
from backend.app.models.donation import Donation
from backend.app.models.recommendation import AiRecommendation
from backend.app.models.relief import ReliefRequest
from backend.app.sandbox.manager import SandboxHandle
from backend.app.sandbox.middleware import SCOPE_KEY

# Kept for backwards compatibility; the effective value is SANDBOX_LOCK_TIMEOUT_SECONDS.
LOCK_TIMEOUT_SECONDS = settings.sandbox_lock_timeout_seconds


class SandboxError(DomainError):
    pass


def session_expired_error() -> SandboxError:
    return SandboxError(
        "SANDBOX_SESSION_EXPIRED",
        "Your sandbox session has expired or was not found. Reload the page to start a fresh "
        "sandbox.",
        status.HTTP_401_UNAUTHORIZED,
    )


def current_handle(request: Request) -> SandboxHandle:
    handle = request.scope.get(SCOPE_KEY)
    if not isinstance(handle, SandboxHandle) or handle.deleted:
        # Never fall back to a shared database.
        raise session_expired_error()
    return handle


def _record_limit(method: str, path: str) -> tuple[type, int, str] | None:
    if method != "POST":
        return None
    prefix = settings.api_prefix.rstrip("/")
    limits = {
        f"{prefix}/requests": (ReliefRequest, settings.sandbox_max_relief_requests, "relief requests"),
        f"{prefix}/donations": (Donation, settings.sandbox_max_donations, "donations"),
        f"{prefix}/distributions": (
            DistributionRecord,
            settings.sandbox_max_distributions,
            "distributions",
        ),
        f"{prefix}/recommendations/generate": (
            AiRecommendation,
            settings.sandbox_max_recommendations,
            "recommendations",
        ),
    }
    return limits.get(path.rstrip("/"))


def _enforce_limits(request: Request, handle: SandboxHandle, db: Session) -> None:
    method = request.method.upper()
    if method in ("GET", "HEAD", "OPTIONS"):
        return
    if handle.storage_bytes() > settings.sandbox_max_db_bytes:
        raise SandboxError(
            "SANDBOX_STORAGE_LIMIT",
            "This sandbox has reached its storage limit. Use Reset Demo to start again.",
            status.HTTP_507_INSUFFICIENT_STORAGE,
        )
    limit = _record_limit(method, request.url.path)
    if limit is not None:
        model, maximum, label = limit
        count = db.scalar(select(func.count()).select_from(model)) or 0
        if count >= maximum:
            raise SandboxError(
                "SANDBOX_RECORD_LIMIT",
                f"This sandbox already holds the maximum of {maximum} {label}. Use Reset Demo "
                "to start again.",
                status.HTTP_429_TOO_MANY_REQUESTS,
            )


def busy_error() -> SandboxError:
    return SandboxError(
        "SANDBOX_BUSY",
        "Your sandbox is busy with another action. Please try again.",
        status.HTTP_503_SERVICE_UNAVAILABLE,
    )


def get_sandbox_db(request: Request) -> Generator[Session, None, None]:
    """Yield a session bound to the caller's own sandbox, serialising work per sandbox.

    The sandbox lock is held until the session is closed, so expiry, eviction and reset can
    never delete or replace the database file underneath an active request. If the sandbox was
    retired meanwhile, its files are removed right after the lock is released (``finish``).
    """
    handle = current_handle(request)
    manager = request.app.state.sandbox_manager
    if not handle.lock.acquire(timeout=settings.sandbox_lock_timeout_seconds):
        raise busy_error()
    try:
        if handle.deleted:
            raise session_expired_error()
        db = handle.session_factory()
        try:
            _enforce_limits(request, handle, db)
            db.rollback()  # end the read transaction used by the limit check
            yield db
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()
    finally:
        handle.lock.release()
        manager.finish(handle)
