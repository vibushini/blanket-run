from fastapi import APIRouter
from pydantic import BaseModel

from backend.app.core.config import settings

router = APIRouter(tags=["health"])


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str


@router.get("/health", response_model=HealthResponse)
def health_check() -> HealthResponse:
    """Return service health status without requiring DB, network, or AI."""
    return HealthResponse(
        status="ok",
        service="blanket-run-api",
        version=settings.app_version,
    )
