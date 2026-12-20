from datetime import datetime, timezone

from sqlalchemy import select, update
from sqlalchemy.orm import Session, selectinload

from backend.app.core.errors import ConflictError, NotFoundError
from backend.app.models.relief import ReliefRequest, ReliefRequestItem
from backend.app.schemas.relief import CreateReliefRequestPayload
from backend.app.services.audit_service import record_audit_event

_ALLOWED_STATUS_TRANSITIONS: set[tuple[str, str]] = {
    ("submitted", "in_review"),
    ("submitted", "cancelled"),
    ("in_review", "cancelled"),
}


def create_relief_request(
    db: Session,
    payload: CreateReliefRequestPayload,
) -> ReliefRequest:
    """Create a relief request, its items, and its audit event in one transaction."""
    request_obj = ReliefRequest(
        requester_name=payload.requester_name,
        requester_type=payload.requester_type,
        city=payload.city,
        locality=payload.locality,
        people_count=payload.people_count,
        urgency=payload.urgency,
        notes=payload.notes,
        status="submitted",
        items=[
            ReliefRequestItem(
                item_type=item.item_type,
                quantity_requested=item.quantity,
                quantity_allocated=0,
            )
            for item in payload.items
        ],
    )
    try:
        db.add(request_obj)
        db.flush()
        record_audit_event(
            db,
            action="created",
            entity_type="relief_request",
            entity_id=request_obj.id,
            actor="public_form",
            details={
                "status": request_obj.status,
                "item_count": len(request_obj.items),
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return get_relief_request(db, request_obj.id)


def list_relief_requests(db: Session) -> list[ReliefRequest]:
    """Return all relief requests ordered newest first with deterministic tie-breaker."""
    stmt = (
        select(ReliefRequest)
        .options(selectinload(ReliefRequest.items))
        .order_by(ReliefRequest.created_at.desc(), ReliefRequest.id.desc())
    )
    return list(db.scalars(stmt).all())


def get_relief_request(db: Session, request_id: str) -> ReliefRequest:
    """Retrieve a single relief request by ID or raise NotFoundError."""
    stmt = (
        select(ReliefRequest)
        .options(selectinload(ReliefRequest.items))
        .where(ReliefRequest.id == request_id)
    )
    request_obj = db.scalar(stmt)
    if request_obj is None:
        raise NotFoundError(f"Relief request '{request_id}' not found.")
    return request_obj


def update_relief_request_status(
    db: Session,
    request_id: str,
    target_status: str,
) -> ReliefRequest:
    """Atomically transition a relief request status if permitted."""
    request_obj = get_relief_request(db, request_id)
    current_status = request_obj.status

    if current_status == target_status:
        return request_obj

    if (current_status, target_status) not in _ALLOWED_STATUS_TRANSITIONS:
        raise ConflictError(
            code="INVALID_STATUS_TRANSITION",
            message=(
                f"Cannot transition relief request from '{current_status}' "
                f"to '{target_status}'."
            ),
        )

    try:
        stmt = (
            update(ReliefRequest)
            .where(
                ReliefRequest.id == request_id,
                ReliefRequest.status == current_status,
            )
            .values(
                status=target_status,
                updated_at=datetime.now(timezone.utc),
            )
        )
        result = db.execute(stmt)
        if result.rowcount != 1:
            db.rollback()
            raise ConflictError(
                code="CONCURRENT_STATUS_CONFLICT",
                message="Relief request status was modified concurrently.",
            )

        record_audit_event(
            db,
            action="status_changed",
            entity_type="relief_request",
            entity_id=request_id,
            actor="coordinator_demo",
            details={
                "from_status": current_status,
                "to_status": target_status,
            },
        )
        db.commit()
    except Exception:
        db.rollback()
        raise

    return get_relief_request(db, request_id)
