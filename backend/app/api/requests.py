from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.schemas.relief import (
    CreateReliefRequestPayload,
    ReliefRequestResponse,
    ReliefRequestStatusUpdatePayload,
)
from backend.app.services.relief_service import (
    create_relief_request,
    get_relief_request,
    list_relief_requests,
    update_relief_request_status,
)

router = APIRouter(prefix="/requests", tags=["relief-requests"])


@router.post(
    "",
    response_model=ReliefRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_request_endpoint(
    payload: CreateReliefRequestPayload,
    db: Session = Depends(get_db),
) -> ReliefRequestResponse:
    request_obj = create_relief_request(db, payload)
    return ReliefRequestResponse.model_validate(request_obj)


@router.get(
    "",
    response_model=list[ReliefRequestResponse],
    status_code=status.HTTP_200_OK,
)
def list_requests_endpoint(
    db: Session = Depends(get_db),
) -> list[ReliefRequestResponse]:
    requests = list_relief_requests(db)
    return [ReliefRequestResponse.model_validate(item) for item in requests]


@router.get(
    "/{request_id}",
    response_model=ReliefRequestResponse,
    status_code=status.HTTP_200_OK,
)
def get_request_endpoint(
    request_id: str,
    db: Session = Depends(get_db),
) -> ReliefRequestResponse:
    request_obj = get_relief_request(db, request_id)
    return ReliefRequestResponse.model_validate(request_obj)


@router.patch(
    "/{request_id}/status",
    response_model=ReliefRequestResponse,
    status_code=status.HTTP_200_OK,
)
def update_request_status_endpoint(
    request_id: str,
    payload: ReliefRequestStatusUpdatePayload,
    db: Session = Depends(get_db),
) -> ReliefRequestResponse:
    request_obj = update_relief_request_status(db, request_id, payload.status)
    return ReliefRequestResponse.model_validate(request_obj)
