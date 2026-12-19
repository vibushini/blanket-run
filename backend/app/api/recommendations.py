from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.schemas.allocation import (
    AllocationPlanRead,
    RecommendationApproveRequest,
    RecommendationRejectRequest,
)
from backend.app.schemas.recommendation import (
    AiRecommendationRead,
    RecommendationGenerateRequest,
    RecommendationGenerateResponse,
    RecommendationStatus,
)
from backend.app.services.allocation_service import (
    approve_recommendation,
    reject_recommendation,
)
from backend.app.services.recommendation_service import (
    generate_recommendations,
    list_recommendations,
)

router = APIRouter(prefix="/recommendations", tags=["recommendations"])


@router.post("/generate", response_model=RecommendationGenerateResponse)
def generate_recommendations_endpoint(
    payload: RecommendationGenerateRequest | None = None,
    db: Session = Depends(get_db),
) -> RecommendationGenerateResponse:
    req = payload or RecommendationGenerateRequest()
    return generate_recommendations(
        db,
        request_ids=req.request_ids,
        regenerate=req.regenerate,
    )


@router.get("", response_model=list[AiRecommendationRead])
def list_recommendations_endpoint(
    status: RecommendationStatus | None = Query(default=None),
    db: Session = Depends(get_db),
) -> list[AiRecommendationRead]:
    return list_recommendations(db, status=status)


@router.post("/{recommendation_id}/approve", response_model=AllocationPlanRead)
def approve_recommendation_endpoint(
    recommendation_id: str,
    payload: RecommendationApproveRequest | None = None,
    db: Session = Depends(get_db),
) -> AllocationPlanRead:
    return approve_recommendation(
        db, recommendation_id, payload or RecommendationApproveRequest()
    )


@router.post("/{recommendation_id}/reject", response_model=AiRecommendationRead)
def reject_recommendation_endpoint(
    recommendation_id: str,
    payload: RecommendationRejectRequest | None = None,
    db: Session = Depends(get_db),
) -> AiRecommendationRead:
    return reject_recommendation(
        db, recommendation_id, payload or RecommendationRejectRequest()
    )
