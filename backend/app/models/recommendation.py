import uuid
from datetime import datetime, timezone

from sqlalchemy import CheckConstraint, DateTime, Float, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uuid4() -> str:
    return str(uuid.uuid4())


class AiRecommendation(Base):
    __tablename__ = "ai_recommendations"
    __table_args__ = (
        CheckConstraint(
            "source IN ('strands_ollama', 'deterministic_fallback', 'ai_disabled')",
            name="ck_ai_rec_source",
        ),
        CheckConstraint(
            "declared_urgency IN ('critical', 'high', 'medium', 'low')",
            name="ck_ai_rec_declared_urgency",
        ),
        CheckConstraint(
            "recommended_urgency IN ('critical', 'high', 'medium', 'low')",
            name="ck_ai_rec_recommended_urgency",
        ),
        CheckConstraint(
            "match_status IN ('full', 'partial', 'unavailable')",
            name="ck_ai_rec_match_status",
        ),
        CheckConstraint(
            "status IN ('pending_review', 'approved', 'modified', 'rejected', 'superseded', 'expired')",
            name="ck_ai_rec_status",
        ),
        Index(
            "uq_ai_rec_pending_request",
            "request_id",
            unique=True,
            sqlite_where=text("status = 'pending_review'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid4)
    request_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("relief_requests.id", ondelete="CASCADE"), nullable=False, index=True
    )
    source: Mapped[str] = mapped_column(String(32), nullable=False)
    model_name: Mapped[str | None] = mapped_column(String(80), nullable=True)
    tools_invoked_json: Mapped[str] = mapped_column(Text, nullable=False, default="[]")
    declared_urgency: Mapped[str] = mapped_column(String(16), nullable=False)
    recommended_urgency: Mapped[str] = mapped_column(String(16), nullable=False)
    priority_score: Mapped[float] = mapped_column(Float, nullable=False)
    priority_rank: Mapped[int] = mapped_column(Integer, nullable=False)
    match_status: Mapped[str] = mapped_column(String(16), nullable=False)
    proposed_items_json: Mapped[str] = mapped_column(Text, nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="pending_review", index=True)
    review_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    snapshot_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utcnow)
