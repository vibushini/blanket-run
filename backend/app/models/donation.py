from datetime import datetime, timezone
import uuid

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from backend.app.db.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _uuid_str() -> str:
    return str(uuid.uuid4())


class Donation(Base):
    __tablename__ = "donations"
    __table_args__ = (
        CheckConstraint(
            "donor_type IN ('individual', 'organization', 'business', 'community_group')",
            name="ck_donations_donor_type",
        ),
        CheckConstraint(
            "condition IN ('new', 'gently_used')",
            name="ck_donations_condition",
        ),
        CheckConstraint(
            "availability IN ('available_now', 'within_3_days', 'within_7_days')",
            name="ck_donations_availability",
        ),
        CheckConstraint(
            "handover_preference IN ('drop_off', 'pickup_requested', 'flexible')",
            name="ck_donations_handover_preference",
        ),
        CheckConstraint(
            "status IN ('pledged', 'received', 'verified', 'allocated', 'cancelled')",
            name="ck_donations_status",
        ),
        Index("ix_donations_status_created_at", "status", "created_at"),
        Index("ix_donations_city_status", "city", "status"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    donor_name: Mapped[str] = mapped_column(String(120), nullable=False)
    donor_type: Mapped[str] = mapped_column(String(32), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    locality: Mapped[str] = mapped_column(String(80), nullable=False)
    condition: Mapped[str] = mapped_column(String(16), nullable=False)
    availability: Mapped[str] = mapped_column(String(16), nullable=False)
    handover_preference: Mapped[str] = mapped_column(String(24), nullable=False)
    notes: Mapped[str] = mapped_column(String(500), nullable=False, default="")
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pledged")
    received_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    verified_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )

    items: Mapped[list["DonationItem"]] = relationship(
        back_populates="donation",
        cascade="all, delete-orphan",
    )


class DonationItem(Base):
    __tablename__ = "donation_items"
    __table_args__ = (
        CheckConstraint(
            "item_type IN ('blanket', 'winter_coat', 'thermal_wear', 'winter_kit')",
            name="ck_donation_items_item_type",
        ),
        CheckConstraint(
            "quantity_pledged >= 1", name="ck_donation_items_qty_pledged"
        ),
        CheckConstraint(
            "quantity_verified IS NULL OR quantity_verified >= 0",
            name="ck_donation_items_qty_verified",
        ),
        UniqueConstraint(
            "donation_id", "item_type", name="uq_donation_items_donation_item"
        ),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    donation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("donations.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    item_type: Mapped[str] = mapped_column(String(32), nullable=False)
    quantity_pledged: Mapped[int] = mapped_column(Integer, nullable=False)
    quantity_verified: Mapped[int | None] = mapped_column(Integer, nullable=True)

    donation: Mapped[Donation] = relationship(back_populates="items")
