"""Sandbox-only endpoints: session status and a reset that affects only the caller."""

from fastapi import APIRouter, Request
from pydantic import BaseModel

from backend.app.core.config import settings
from backend.app.sandbox.deps import busy_error, current_handle, session_expired_error

router = APIRouter(prefix="/sandbox", tags=["sandbox"])


class SandboxLimits(BaseModel):
    relief_requests: int
    donations: int
    distributions: int
    recommendations: int
    writes_per_minute: int


class SandboxStatus(BaseModel):
    mode: str = "interactive_sandbox"
    ai_enabled: bool
    recommendation_source: str = "ai_disabled"
    idle_timeout_seconds: int
    limits: SandboxLimits


class SandboxResetResponse(BaseModel):
    status: str = "reset"


@router.get("/session", response_model=SandboxStatus)
def sandbox_session(request: Request) -> SandboxStatus:
    current_handle(request)  # 401 if the middleware did not attach a sandbox
    return SandboxStatus(
        ai_enabled=settings.ai_enabled,
        idle_timeout_seconds=settings.sandbox_idle_ttl_seconds,
        limits=SandboxLimits(
            relief_requests=settings.sandbox_max_relief_requests,
            donations=settings.sandbox_max_donations,
            distributions=settings.sandbox_max_distributions,
            recommendations=settings.sandbox_max_recommendations,
            writes_per_minute=settings.sandbox_writes_per_minute,
        ),
    )


@router.post("/reset", response_model=SandboxResetResponse)
def sandbox_reset(request: Request) -> SandboxResetResponse:
    handle = current_handle(request)
    manager = request.app.state.sandbox_manager
    if not handle.lock.acquire(timeout=settings.sandbox_lock_timeout_seconds):
        raise busy_error()
    try:
        if handle.deleted:
            raise session_expired_error()
        manager.reset(handle)
    finally:
        handle.lock.release()
        manager.finish(handle)
    return SandboxResetResponse()
