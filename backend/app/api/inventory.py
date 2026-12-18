from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.schemas.inventory import (
    InventoryLotResponse,
    InventorySummaryResponse,
)
from backend.app.services.inventory_service import (
    get_inventory_summary,
    list_inventory_lots,
)

router = APIRouter(prefix="/inventory", tags=["inventory"])


@router.get(
    "",
    response_model=InventorySummaryResponse,
    status_code=status.HTTP_200_OK,
)
def get_inventory_endpoint(
    db: Session = Depends(get_db),
) -> InventorySummaryResponse:
    return get_inventory_summary(db)


@router.get(
    "/lots",
    response_model=list[InventoryLotResponse],
    status_code=status.HTTP_200_OK,
)
def list_inventory_lots_endpoint(
    db: Session = Depends(get_db),
) -> list[InventoryLotResponse]:
    lots = list_inventory_lots(db)
    return [InventoryLotResponse.model_validate(lot) for lot in lots]
