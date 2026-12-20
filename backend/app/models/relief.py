from datetime import datetime, timezone
import uuid

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.db.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _uuid_str() -> str:
    return str(uuid.uuid4())


class ReliefRequest(Base):
    __tablename__ = "relief_requests"
    __table_args__ = (
        CheckConstraint(
            "requester_type IN ('individual', 'family', 'shelter', 'community_organization')",
            name="ck_relief_requests_requester_type",
        ),
        CheckConstraint(
            "urgency IN ('low', 'medium', 'high', 'critical')",
            name="ck_relief_requests_urgency",
        ),
        CheckConstraint(
            "status IN ('submitted', 'in_review', 'approved', 'dispatched', 'completed', 'cancelled')",
            name="ck_relief_requests_status",
        ),
        CheckConstraint(
            "ai_assessed_urgency IS NULL OR ai_assessed_urgency IN ('low', 'medium', 'high', 'critical')",
            name="ck_relief_requests_ai_assessed_urgency",
        ),
        CheckConstraint("people_count >= 1", name="ck_relief_requests_people_count"),
        Index("ix_relief_requests_status_created_at", "status", "created_at"),
        Index("ix_relief_requests_city_status", "city", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    requester_name: Mapped[str] = mapped_column(String(120), nullable=False)
    requester_type: Mapped[str] = mapped_column(String(32), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    locality: Mapped[str] = mapped_column(String(80), nullable=False)
    people_count: Mapped[int] = mapped_column(Integer, nullable=False)
    urgency: Mapped[str] = mapped_column(String(16), nullable=False)
    notes: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="submitted")
    ai_assessed_urgency: Mapped[str | None] = mapped_column(String(16), nullable=True)
    ai_assessment_rationale: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_assessed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )

    items: Mapped[list["ReliefRequestItem"]] = relationship(
        back_populates="request",
        cascade="all, delete-orphan",
    )


class ReliefRequestItem(Base):
    __tablename__ = "relief_request_items"
    __table_args__ = (
        CheckConstraint(
            "item_type IN ('blanket', 'winter_coat', 'thermal_wear', 'winter_kit')",
            name="ck_relief_request_items_item_type",
        ),
        CheckConstraint(
            "quantity_requested >= 1", name="ck_relief_request_items_qty_requested"
        ),
        CheckConstraint(
            "quantity_allocated >= 0", name="ck_relief_request_items_qty_allocated"
        ),
        CheckConstraint(
            "quantity_allocated <= quantity_requested",
            name="ck_relief_request_items_allocated_le_requested",
        ),
        UniqueConstraint(
            "request_id", "item_type", name="uq_relief_request_items_request_item"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    request_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("relief_requests.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    item_type: Mapped[str] = mapped_column(String(32), nullable=False)
    quantity_requested: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity_allocated: Mapped[int] = mapped_column(Integer, nullable=False, default=0)

    request: Mapped[ReliefRequest] = relationship(back_populates="items")
