import uuid
from datetime import datetime, timezone

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.db.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _uuid_str() -> str:
    return str(uuid.uuid4())


class AllocationPlan(Base):
    __tablename__ = "allocation_plans"
    __table_args__ = (
        CheckConstraint(
            "status IN ('approved', 'in_progress', 'completed', 'cancelled')",
            name="ck_allocation_plans_status",
        ),
        Index("ix_allocation_plans_request_status", "request_id", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    request_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("relief_requests.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    recommendation_id: Mapped[str | None] = mapped_column(
        String(36),
        ForeignKey("ai_recommendations.id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="approved")
    approved_by: Mapped[str] = mapped_column(String(80), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )

    items: Mapped[list["AllocationItem"]] = relationship(
        back_populates="allocation_plan",
        cascade="all, delete-orphan",
    )


class AllocationItem(Base):
    __tablename__ = "allocation_items"
    __table_args__ = (
        CheckConstraint(
            "item_type IN ('blanket', 'winter_coat', 'thermal_wear', 'winter_kit')",
            name="ck_allocation_items_item_type",
        ),
        CheckConstraint("quantity > 0", name="ck_allocation_items_quantity"),
        UniqueConstraint("allocation_plan_id", "lot_id", name="uq_allocation_items_plan_lot"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    allocation_plan_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("allocation_plans.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    request_item_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("relief_request_items.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    lot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("inventory_lots.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    item_type: Mapped[str] = mapped_column(String(32), nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, nullable=False)

    allocation_plan: Mapped["AllocationPlan"] = relationship(back_populates="items")


class DistributionRecord(Base):
    __tablename__ = "distribution_records"
    __table_args__ = (
        CheckConstraint(
            "status IN ('scheduled', 'in_transit', 'delivered', 'cancelled')",
            name="ck_distribution_records_status",
        ),
        Index(
            "uq_dist_active_plan",
            "allocation_plan_id",
            unique=True,
            sqlite_where=text("status != 'cancelled'"),
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    allocation_plan_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("allocation_plans.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="scheduled")
    carrier_label: Mapped[str] = mapped_column(String(120), nullable=False)
    handoff_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    dispatched_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )
