from fastapi import APIRouter

from backend.app.api.allocations import router as allocations_router
from backend.app.api.distributions import router as distributions_router
from backend.app.api.donations import router as donations_router
from backend.app.api.health import router as health_router
from backend.app.api.inventory import router as inventory_router
from backend.app.api.recommendations import router as recommendations_router
from backend.app.api.requests import router as requests_router
from backend.app.core.config import settings

api_router = APIRouter(prefix=settings.api_prefix)
api_router.include_router(health_router)
api_router.include_router(requests_router)
api_router.include_router(donations_router)
api_router.include_router(inventory_router)
api_router.include_router(recommendations_router)
api_router.include_router(allocations_router)
api_router.include_router(distributions_router)
