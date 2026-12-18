from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models.donation import Donation, DonationItem
from backend.app.models.inventory import InventoryLot
from backend.app.schemas.common import ResourceItemType
from backend.app.schemas.inventory import (
    DonationStatusCounts,
    InventoryCategorySummary,
    InventorySummaryResponse,
    InventoryTotals,
)

_ALL_ITEM_TYPES: tuple[ResourceItemType, ...] = (
    "blanket",
    "winter_coat",
    "thermal_wear",
    "winter_kit",
)


def get_inventory_summary(db: Session) -> InventorySummaryResponse:
    """Compute category-level and overall inventory summaries.

    Pledged and received donations never count as available physical stock.
    """
    pledged_rows = db.execute(
        select(
            DonationItem.item_type,
            func.coalesce(func.sum(DonationItem.quantity_pledged), 0),
        )
        .join(Donation, Donation.id == DonationItem.donation_id)
        .where(Donation.status == "pledged")
        .group_by(DonationItem.item_type)
    ).all()
    pledged_by_type = {row[0]: int(row[1]) for row in pledged_rows}

    received_rows = db.execute(
        select(
            DonationItem.item_type,
            func.coalesce(func.sum(DonationItem.quantity_pledged), 0),
        )
        .join(Donation, Donation.id == DonationItem.donation_id)
        .where(Donation.status == "received")
        .group_by(DonationItem.item_type)
    ).all()
    received_by_type = {row[0]: int(row[1]) for row in received_rows}

    lot_rows = db.execute(
        select(
            InventoryLot.item_type,
            func.coalesce(func.sum(InventoryLot.verified_qty), 0),
            func.coalesce(func.sum(InventoryLot.reserved_qty), 0),
            func.coalesce(func.sum(InventoryLot.distributed_qty), 0),
        ).group_by(InventoryLot.item_type)
    ).all()
    lots_by_type = {
        row[0]: (int(row[1]), int(row[2]), int(row[3])) for row in lot_rows
    }

    categories: list[InventoryCategorySummary] = []
    for item_type in _ALL_ITEM_TYPES:
        verified_qty, reserved_qty, distributed_qty = lots_by_type.get(
            item_type, (0, 0, 0)
        )
        available_qty = verified_qty - reserved_qty - distributed_qty
        categories.append(
            InventoryCategorySummary(
                item_type=item_type,
                pledged_qty=pledged_by_type.get(item_type, 0),
                received_unverified_qty=received_by_type.get(item_type, 0),
                verified_qty=verified_qty,
                reserved_qty=reserved_qty,
                distributed_qty=distributed_qty,
                available_qty=available_qty,
            )
        )

    totals = InventoryTotals(
        pledged_qty=sum(c.pledged_qty for c in categories),
        received_unverified_qty=sum(c.received_unverified_qty for c in categories),
        verified_qty=sum(c.verified_qty for c in categories),
        reserved_qty=sum(c.reserved_qty for c in categories),
        distributed_qty=sum(c.distributed_qty for c in categories),
        available_qty=sum(c.available_qty for c in categories),
    )

    status_rows = db.execute(
        select(Donation.status, func.count(Donation.id)).group_by(Donation.status)
    ).all()
    counts_map = {row[0]: int(row[1]) for row in status_rows}
    donation_status_counts = DonationStatusCounts(
        pledged=counts_map.get("pledged", 0),
        received=counts_map.get("received", 0),
        verified=counts_map.get("verified", 0),
        allocated=counts_map.get("allocated", 0),
        cancelled=counts_map.get("cancelled", 0),
    )

    return InventorySummaryResponse(
        categories=categories,
        totals=totals,
        donation_status_counts=donation_status_counts,
    )


def list_inventory_lots(db: Session) -> list[InventoryLot]:
    """Return all verified inventory lots ordered newest first."""
    stmt = select(InventoryLot).order_by(
        InventoryLot.created_at.desc(), InventoryLot.id.desc()
    )
    return list(db.scalars(stmt).all())
