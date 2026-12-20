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


def create_app() -> FastAPI:
    """Create and configure the Blanket Run FastAPI application."""
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        description="Local-first, demo-only API for Blanket Run winter relief coordination.",
        version=settings.app_version,
        lifespan=_public_demo_lifespan if settings.demo_seed_on_startup else None,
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

    if settings.frontend_dist_dir:
        from backend.app.web import mount_frontend

        mount_frontend(app, settings.frontend_dist_dir, settings.api_prefix)

    return app


app = create_app()
