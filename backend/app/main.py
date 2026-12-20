from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.router import api_router
from backend.app.core.config import settings
from backend.app.core.errors import register_exception_handlers
from backend.app.core.logging import configure_logging


@asynccontextmanager
async def _public_demo_lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Create tables and seed synthetic data (only when DEMO_SEED_ON_STARTUP=true)."""
    from backend.app.db.demo_seed import seed_public_demo_data
    from backend.app.db.session import get_session_factory, init_db

    init_db()
    with get_session_factory()() as db:
        seed_public_demo_data(db)
    yield


def _build_sandbox_manager():  # type: ignore[no-untyped-def]
    from backend.app.db.demo_seed import seed_public_demo_data
    from backend.app.sandbox.manager import SandboxManager

    return SandboxManager(
        settings.sandbox_dir,
        max_sessions=settings.sandbox_max_sessions,
        idle_ttl_seconds=settings.sandbox_idle_ttl_seconds,
        max_age_seconds=settings.sandbox_max_age_seconds,
        evict_idle_after_seconds=settings.sandbox_evict_idle_after_seconds,
        seed=seed_public_demo_data,
    )


def _install_public_sandbox(app: FastAPI) -> None:
    """Interactive sandbox: every /api data request runs against the caller's own database."""
    from backend.app.db.session import get_db
    from backend.app.sandbox.api import router as sandbox_router
    from backend.app.sandbox.deps import get_sandbox_db
    from backend.app.sandbox.middleware import SandboxMiddleware

    manager = _build_sandbox_manager()
    app.state.sandbox_manager = manager
    app.dependency_overrides[get_db] = get_sandbox_db
    app.include_router(sandbox_router, prefix=settings.api_prefix)
    app.add_middleware(
        SandboxMiddleware,
        manager=manager,
        api_prefix=settings.api_prefix,
        max_body_bytes=settings.sandbox_max_body_bytes,
        writes_per_minute=settings.sandbox_writes_per_minute,
        requests_per_minute_per_ip=settings.sandbox_requests_per_minute_per_ip,
        new_sessions_per_hour_per_ip=settings.sandbox_new_sessions_per_hour_per_ip,
        cookie_secure=settings.sandbox_cookie_secure,
        cookie_max_age=settings.sandbox_max_age_seconds,
        extra_allowed_origins=settings.cors_origins,
        allowed_origins=settings.sandbox_allowed_origins,
        client_ip_source=settings.sandbox_client_ip_source,
        trusted_proxy_hops=settings.sandbox_trusted_proxy_hops,
        new_sessions_per_hour_global=settings.sandbox_new_sessions_per_hour_global,
        max_concurrent_per_session=settings.sandbox_max_concurrent_requests_per_session,
        max_concurrent_per_ip=settings.sandbox_max_concurrent_requests_per_ip,
        body_timeout_seconds=settings.sandbox_body_timeout_seconds,
        queue_timeout_seconds=settings.sandbox_lock_timeout_seconds,
        limiter_max_keys=settings.sandbox_rate_limiter_max_keys,
    )
    # Outermost: every sandbox-mode response (API, errors, SPA) gets browser security headers.
    from backend.app.sandbox.security_headers import SecurityHeadersMiddleware

    app.add_middleware(SecurityHeadersMiddleware, hsts=settings.sandbox_cookie_secure)


@asynccontextmanager
async def _public_sandbox_lifespan(app: FastAPI) -> AsyncIterator[None]:
    manager = app.state.sandbox_manager
    manager.start()
    try:
        yield
    finally:
        manager.close()


def create_app() -> FastAPI:
    """Create and configure the Blanket Run FastAPI application."""
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        description="Local-first, demo-only API for Blanket Run winter relief coordination.",
        version=settings.app_version,
        lifespan=(
            _public_sandbox_lifespan
            if settings.public_sandbox_mode
            else _public_demo_lifespan
            if settings.demo_seed_on_startup
            else None
        ),
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PATCH", "OPTIONS"],
        allow_headers=["Content-Type"],
    )

    if settings.public_demo_mode:
        from backend.app.core.demo_mode import PublicDemoReadOnlyMiddleware

        app.add_middleware(PublicDemoReadOnlyMiddleware)

    register_exception_handlers(app)
    app.include_router(api_router)

    if settings.public_sandbox_mode:
        _install_public_sandbox(app)

    if settings.frontend_dist_dir:
        from backend.app.web import mount_frontend

        mount_frontend(app, settings.frontend_dist_dir, settings.api_prefix)

    return app


app = create_app()
