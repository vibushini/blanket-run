from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from backend.app.schemas.common import UTCDateTime, UrgencyLevel
from backend.app.schemas.matching import MatchStatus, ResourceMatchBreakdown

RecommendationSource = Literal["strands_ollama", "deterministic_fallback", "ai_disabled"]
BatchRecommendationSource = Literal[
    "strands_ollama",
    "deterministic_fallback",
    "ai_disabled",
    "existing_only",
    "mixed",
]
RecommendationStatus = Literal[
    "pending_review",
    "approved",
    "modified",
    "rejected",
    "superseded",
    "expired",
]


class RecommendationGenerateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    request_ids: list[str] | None = Field(default=None, max_length=20)
    regenerate: bool = False


class AiRecommendationRead(BaseModel):
    id: str
    request_id: str
    source: RecommendationSource
    model_name: str | None = None
    tools_invoked: list[str]
    declared_urgency: UrgencyLevel
    recommended_urgency: UrgencyLevel
    priority_score: float
    priority_rank: int
    match_status: MatchStatus
    proposed_items: list[ResourceMatchBreakdown]
    rationale: str
    status: RecommendationStatus
    snapshot_at: UTCDateTime
    created_at: UTCDateTime


class RecommendationGenerateResponse(BaseModel):
    generated_count: int
    reused_count: int = 0
    superseded_count: int
    source: BatchRecommendationSource
    model_name: str | None = None
    fallback_reason: str | None = None
    snapshot_at: UTCDateTime
    recommendations: list[AiRecommendationRead]
