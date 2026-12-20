from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.schemas.donation import (
    CreateDonationPayload,
    DonationResponse,
    DonationStatusUpdatePayload,
)
from backend.app.services.donation_service import (
    create_donation,
    get_donation,
    list_donations,
    update_donation_status,
)

router = APIRouter(prefix="/donations", tags=["donations"])


@router.post(
    "",
    response_model=DonationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_donation_endpoint(
    payload: CreateDonationPayload,
    db: Session = Depends(get_db),
) -> DonationResponse:
    donation_obj = create_donation(db, payload)
    return DonationResponse.model_validate(donation_obj)


@router.get(
    "",
    response_model=list[DonationResponse],
    status_code=status.HTTP_200_OK,
)
def list_donations_endpoint(
    db: Session = Depends(get_db),
) -> list[DonationResponse]:
    donations = list_donations(db)
    return [DonationResponse.model_validate(item) for item in donations]


@router.get(
    "/{donation_id}",
    response_model=DonationResponse,
    status_code=status.HTTP_200_OK,
)
def get_donation_endpoint(
    donation_id: str,
    db: Session = Depends(get_db),
) -> DonationResponse:
    donation_obj = get_donation(db, donation_id)
    return DonationResponse.model_validate(donation_obj)


@router.patch(
    "/{donation_id}/status",
    response_model=DonationResponse,
    status_code=status.HTTP_200_OK,
)
def update_donation_status_endpoint(
    donation_id: str,
    payload: DonationStatusUpdatePayload,
    db: Session = Depends(get_db),
) -> DonationResponse:
    donation_obj = update_donation_status(db, donation_id, payload)
    return DonationResponse.model_validate(donation_obj)
