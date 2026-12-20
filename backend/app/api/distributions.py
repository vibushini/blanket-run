from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.schemas.allocation import (
    DistributionCreateRequest,
    DistributionRecordRead,
    DistributionStatusUpdateRequest,
)
from backend.app.services.allocation_service import (
    create_distribution,
    list_distributions,
    update_distribution_status,
)

router = APIRouter(prefix="/distributions", tags=["distributions"])


@router.post("", response_model=DistributionRecordRead, status_code=status.HTTP_201_CREATED)
def create_distribution_endpoint(
    payload: DistributionCreateRequest,
    db: Session = Depends(get_db),
) -> DistributionRecordRead:
    return create_distribution(db, payload)


@router.get("", response_model=list[DistributionRecordRead])
def list_distributions_endpoint(
    db: Session = Depends(get_db),
) -> list[DistributionRecordRead]:
    return list_distributions(db)


@router.patch("/{distribution_id}/status", response_model=DistributionRecordRead)
def update_distribution_status_endpoint(
    distribution_id: str,
    payload: DistributionStatusUpdateRequest,
    db: Session = Depends(get_db),
) -> DistributionRecordRead:
    return update_distribution_status(db, distribution_id, payload)
