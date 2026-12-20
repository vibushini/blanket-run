from datetime import datetime, timezone

from sqlalchemy import select, text, update
from sqlalchemy.orm import Session, selectinload

from backend.app.core.errors import ConflictError, NotFoundError
from backend.app.models.donation import Donation, DonationItem
from backend.app.models.inventory import InventoryLot, InventoryMovement
from backend.app.schemas.donation import (
    CreateDonationPayload,
    DonationStatusUpdatePayload,
)
from backend.app.services.audit_service import record_audit_event

_ALLOWED_DONATION_TRANSITIONS: set[tuple[str, str]] = {
    ("pledged", "received"),
    ("received", "verified"),
    ("pledged", "cancelled"),
    ("received", "cancelled"),
}


def create_donation(db: Session, payload: CreateDonationPayload) -> Donation:
    """Create a pledged donation, its items, and its audit event in one transaction."""
    donation_obj = Donation(
        donor_name=payload.donor_name,
        donor_type=payload.donor_type,
        city=payload.city,
        locality=payload.locality,
        condition=payload.condition,
        availability=payload.availability,
        handover_preference=payload.handover_preference,
        notes=payload.notes,
        status="pledged",
        items=[
            DonationItem(
                item_type=item.item_type,
                quantity_pledged=item.quantity,
                quantity_verified=None,
            )
            for item in payload.items
        ],
    )
    try:
        db.add(donation_obj)
        db.flush()
        record_audit_event(
            db,
            action="created",
            entity_type="donation",
            entity_id=donation_obj.id,
            actor="public_form",
            details={
                "status": donation_obj.status,
                "item_count": len(donation_obj.items),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return get_donation(db, donation_obj.id)


def list_donations(db: Session) -> list[Donation]:
    """Return all donations ordered newest first with deterministic ID tie-breaker."""
    stmt = (
        select(Donation)
        .options(selectinload(Donation.items))
        .order_by(Donation.created_at.desc(), Donation.id.desc())
    )
    return list(db.scalars(stmt).all())


def get_donation(db: Session, donation_id: str) -> Donation:
    """Retrieve a single donation by ID or raise NotFoundError."""
    stmt = (
        select(Donation)
        .options(selectinload(Donation.items))
        .where(Donation.id == donation_id)
    )
    donation_obj = db.scalar(stmt)
    if donation_obj is None:
        raise NotFoundError(f"Donation '{donation_id}' not found.")
    return donation_obj


def update_donation_status(
    db: Session,
    donation_id: str,
    payload: DonationStatusUpdatePayload,
) -> Donation:
    """Atomically transition a donation status, creating inventory lots on verification."""
    if not db.in_transaction():
        db.execute(text("BEGIN IMMEDIATE"))

    donation_obj = get_donation(db, donation_id)
    current_status = donation_obj.status
    target_status = payload.status

    if target_status != "verified" and payload.verified_items is not None:
        db.rollback()
        raise ConflictError(
            code="VERIFIED_ITEMS_NOT_ALLOWED",
            message="verified_items may only be provided for verification.",
        )

    if target_status == "verified" and not payload.verified_items:
        db.rollback()
        raise ConflictError(
            code="VERIFICATION_ITEMS_REQUIRED",
            message="Explicit verified_items are required for verification.",
        )

    # Idempotency handling
    if current_status == target_status:
        if target_status != "verified":
            db.commit()
            return donation_obj

        existing_verified = {
            item.item_type: (item.quantity_verified or 0)
            for item in donation_obj.items
        }
        incoming_verified = {
            item.item_type: item.quantity_verified for item in payload.verified_items
        }
        for item_type in existing_verified:
            incoming_verified.setdefault(item_type, 0)

        if incoming_verified == existing_verified:
            db.commit()
            return donation_obj

        raise ConflictError(
            code="CONFLICTING_VERIFICATION",
            message="Donation is already verified with different item quantities.",
        )

    if (current_status, target_status) not in _ALLOWED_DONATION_TRANSITIONS:
        raise ConflictError(
            code="INVALID_STATUS_TRANSITION",
            message=(
                f"Cannot transition donation from '{current_status}' to '{target_status}'."
            ),
        )

    now = datetime.now(timezone.utc)

    try:
        if target_status == "received":
            stmt = (
                update(Donation)
                .where(Donation.id == donation_id, Donation.status == "pledged")
                .values(status="received", received_at=now, updated_at=now)
            )
            if db.execute(stmt).rowcount != 1:
                db.rollback()
                raise ConflictError(
                    code="CONCURRENT_STATUS_CONFLICT",
                    message="Donation status was modified concurrently.",
                )
            record_audit_event(
                db,
                action="status_changed",
                entity_type="donation",
                entity_id=donation_id,
                actor="coordinator_demo",
                details={"from_status": "pledged", "to_status": "received"},
            )
        elif target_status == "cancelled":
            stmt = (
                update(Donation)
                .where(
                    Donation.id == donation_id,
                    Donation.status == current_status,
                )
                .values(status="cancelled", updated_at=now)
            )
            if db.execute(stmt).rowcount != 1:
                db.rollback()
                raise ConflictError(
                    code="CONCURRENT_STATUS_CONFLICT",
                    message="Donation status was modified concurrently.",
                )
            record_audit_event(
                db,
                action="status_changed",
                entity_type="donation",
                entity_id=donation_id,
                actor="coordinator_demo",
                details={"from_status": current_status, "to_status": "cancelled"},
            )
        elif target_status == "verified":
            if not payload.verified_items:
                raise ConflictError(
                    code="VERIFICATION_ITEMS_REQUIRED",
                    message="Explicit verified_items are required to verify a donation.",
                )

            pledged_by_type = {item.item_type: item for item in donation_obj.items}
            verified_map: dict[str, int] = {}
            for v_item in payload.verified_items:
                if v_item.item_type not in pledged_by_type:
                    raise ConflictError(
                        code="UNKNOWN_VERIFIED_ITEM",
                        message=f"Item type '{v_item.item_type}' was not pledged in this donation.",
                    )
                pledged_item = pledged_by_type[v_item.item_type]
                if v_item.quantity_verified > pledged_item.quantity_pledged:
                    raise ConflictError(
                        code="VERIFIED_EXCEEDS_PLEDGED",
                        message=(
                            f"Verified quantity ({v_item.quantity_verified}) for '{v_item.item_type}' "
                            f"exceeds pledged quantity ({pledged_item.quantity_pledged})."
                        ),
                    )
                verified_map[v_item.item_type] = v_item.quantity_verified

            total_verified = sum(verified_map.values())
            if total_verified <= 0:
                raise ConflictError(
                    code="ZERO_VERIFIED_QUANTITY",
                    message="At least one item must have a positive verified quantity.",
                )

            stmt = (
                update(Donation)
                .where(Donation.id == donation_id, Donation.status == "received")
                .values(status="verified", verified_at=now, updated_at=now)
            )
            if db.execute(stmt).rowcount != 1:
                db.rollback()
                raise ConflictError(
                    code="CONCURRENT_STATUS_CONFLICT",
                    message="Donation status was modified concurrently.",
                )

            for item_type, pledged_item in pledged_by_type.items():
                qty_verified = verified_map.get(item_type, 0)
                pledged_item.quantity_verified = qty_verified

                if qty_verified > 0:
                    lot = InventoryLot(
                        donation_id=donation_obj.id,
                        donation_item_id=pledged_item.id,
                        item_type=item_type,
                        condition=donation_obj.condition,
                        city=donation_obj.city,
                        locality=donation_obj.locality,
                        verified_qty=qty_verified,
                        reserved_qty=0,
                        distributed_qty=0,
                    )
                    db.add(lot)
                    db.flush()
                    db.add(
                        InventoryMovement(
                            lot_id=lot.id,
                            movement_type="verified_intake",
                            quantity_delta=qty_verified,
                            actor="coordinator_demo",
                            reason="Physical verification of received donation",
                        )
                    )

            record_audit_event(
                db,
                action="verified",
                entity_type="donation",
                entity_id=donation_id,
                actor="coordinator_demo",
                details={
                    "from_status": "received",
                    "to_status": "verified",
                    "verified_total": total_verified,
                },
            )

        db.commit()
    except Exception:
        db.rollback()
        raise

    return get_donation(db, donation_id)
