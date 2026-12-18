from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from backend.app.core.errors import NotFoundError
from backend.app.models.donation import Donation, DonationItem
from backend.app.schemas.donation import CreateDonationPayload
from backend.app.services.audit_service import record_audit_event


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
