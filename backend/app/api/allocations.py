from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.schemas.allocation import AllocationPlanRead
from backend.app.services.allocation_service import cancel_allocation, list_allocations

router = APIRouter(prefix="/allocations", tags=["allocations"])


class AllocationCancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(default="Allocation cancelled", max_length=255)


@router.get("", response_model=list[AllocationPlanRead])
def list_allocations_endpoint(
    db: Session = Depends(get_db),
) -> list[AllocationPlanRead]:
    return list_allocations(db)


@router.post("/{allocation_id}/cancel", response_model=AllocationPlanRead)
def cancel_allocation_endpoint(
    allocation_id: str,
    payload: AllocationCancelRequest | None = None,
    db: Session = Depends(get_db),
) -> AllocationPlanRead:
    req = payload or AllocationCancelRequest()
    return cancel_allocation(db, allocation_id, reason=req.reason)
