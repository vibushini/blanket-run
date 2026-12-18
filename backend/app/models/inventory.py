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
from sqlalchemy.orm import Mapped, mapped_column

from backend.app.db.base import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _uuid_str() -> str:
    return str(uuid.uuid4())


class InventoryLot(Base):
    __tablename__ = "inventory_lots"
    __table_args__ = (
        CheckConstraint(
            "item_type IN ('blanket', 'winter_coat', 'thermal_wear', 'winter_kit')",
            name="ck_inventory_lots_item_type",
        ),
        CheckConstraint(
            "condition IN ('new', 'gently_used')",
            name="ck_inventory_lots_condition",
        ),
        CheckConstraint("verified_qty >= 0", name="ck_inventory_lots_verified_qty"),
        CheckConstraint("reserved_qty >= 0", name="ck_inventory_lots_reserved_qty"),
        CheckConstraint(
            "distributed_qty >= 0", name="ck_inventory_lots_distributed_qty"
        ),
        CheckConstraint(
            "reserved_qty + distributed_qty <= verified_qty",
            name="ck_inventory_lots_stock_invariant",
        ),
        UniqueConstraint("donation_item_id", name="uq_inventory_lots_donation_item"),
        Index("ix_inventory_lots_item_type_city", "item_type", "city"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    donation_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("donations.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    donation_item_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("donation_items.id", ondelete="RESTRICT"),
        nullable=False,
    )
    item_type: Mapped[str] = mapped_column(String(32), nullable=False)
    condition: Mapped[str] = mapped_column(String(16), nullable=False)
    city: Mapped[str] = mapped_column(String(80), nullable=False)
    locality: Mapped[str] = mapped_column(String(80), nullable=False)
    verified_qty: Mapped[int] = mapped_column(Integer, nullable=False)
    reserved_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    distributed_qty: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now, onupdate=_utc_now
    )

    @property
    def available_qty(self) -> int:
        return self.verified_qty - self.reserved_qty - self.distributed_qty


class InventoryMovement(Base):
    __tablename__ = "inventory_movements"
    __table_args__ = (
        CheckConstraint(
            "movement_type IN ('verified_intake', 'reserved', 'released', 'distributed', 'adjustment')",
            name="ck_inventory_movements_type",
        ),
        Index("ix_inventory_movements_lot_created_at", "lot_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=_uuid_str)
    lot_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("inventory_lots.id", ondelete="RESTRICT"),
        nullable=False,
    )
    allocation_plan_id: Mapped[str | None] = mapped_column(String(36), nullable=True)
    movement_type: Mapped[str] = mapped_column(String(24), nullable=False)
    quantity_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    actor: Mapped[str] = mapped_column(String(64), nullable=False)
    reason: Mapped[str] = mapped_column(String(255), nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_now
    )
