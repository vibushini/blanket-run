import json
from datetime import datetime, timezone

from sqlalchemy import func, select, text, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from backend.app.core.errors import ConflictError, DomainError, NotFoundError
from backend.app.models.allocation import (
    AllocationItem,
    AllocationPlan,
    DistributionRecord,
)
from backend.app.models.donation import Donation
from backend.app.models.inventory import InventoryLot, InventoryMovement
from backend.app.models.recommendation import AiRecommendation
from backend.app.models.relief import ReliefRequest, ReliefRequestItem
from backend.app.schemas.allocation import (
    AllocationItemRead,
    AllocationPlanRead,
    DistributionCreateRequest,
    DistributionRecordRead,
    DistributionStatusUpdateRequest,
    RecommendationApproveRequest,
    RecommendationRejectRequest,
)
from backend.app.schemas.recommendation import AiRecommendationRead
from backend.app.services.audit_service import record_audit_event
from backend.app.services.recommendation_service import _to_read_schema as _rec_to_read


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _begin_immediate_if_needed(db: Session) -> None:
    if db.bind is not None and db.bind.dialect.name == "sqlite" and not db.in_transaction():
        db.execute(text("BEGIN IMMEDIATE"))


def _plan_to_read(plan: AllocationPlan) -> AllocationPlanRead:
    return AllocationPlanRead(
        id=plan.id,
        request_id=plan.request_id,
        recommendation_id=plan.recommendation_id,
        status=plan.status,  # type: ignore[arg-type]
        approved_by=plan.approved_by,
        notes=plan.notes,
        items=[
            AllocationItemRead(
                id=item.id,
                request_item_id=item.request_item_id,
                lot_id=item.lot_id,
                item_type=item.item_type,  # type: ignore[arg-type]
                quantity=item.quantity,
            )
            for item in plan.items
        ],
        created_at=plan.created_at,
        updated_at=plan.updated_at,
    )


def _dist_to_read(dist: DistributionRecord) -> DistributionRecordRead:
    return DistributionRecordRead(
        id=dist.id,
        allocation_plan_id=dist.allocation_plan_id,
        status=dist.status,  # type: ignore[arg-type]
        carrier_label=dist.carrier_label,
        handoff_notes=dist.handoff_notes,
        dispatched_at=dist.dispatched_at,
        delivered_at=dist.delivered_at,
        created_at=dist.created_at,
        updated_at=dist.updated_at,
    )


def approve_recommendation(
    db: Session,
    recommendation_id: str,
    payload: RecommendationApproveRequest,
) -> AllocationPlanRead:
    _begin_immediate_if_needed(db)
    try:
        rec = db.get(AiRecommendation, recommendation_id)
        if rec is None:
            raise NotFoundError(f"Recommendation '{recommendation_id}' not found.")
        if rec.status != "pending_review":
            raise ConflictError(
                code="RECOMMENDATION_ALREADY_REVIEWED",
                message=f"Recommendation '{recommendation_id}' has status '{rec.status}' and cannot be approved.",
            )

        req = db.scalar(
            select(ReliefRequest)
            .options(selectinload(ReliefRequest.items))
            .where(ReliefRequest.id == rec.request_id)
        )
        if req is None:
            raise NotFoundError(f"Relief request '{rec.request_id}' not found.")
        if req.status not in ("submitted", "in_review", "approved", "dispatched"):
            raise ConflictError(
                code="REQUEST_NOT_ELIGIBLE",
                message=f"Relief request '{req.id}' has status '{req.status}' and cannot receive allocations.",
            )

        # Build requested allocation lines
        lines: list[tuple[str, str, int]] = []
        if payload.items_override is not None:
            for item in payload.items_override:
                lines.append((item.lot_id, item.item_type, item.quantity))
        else:
            raw_items = json.loads(rec.proposed_items_json)
            for item_block in raw_items:
                for lp in item_block.get("lot_proposals", []):
                    if lp["quantity"] > 0:
                        lines.append((lp["lot_id"], lp["item_type"], int(lp["quantity"])))

        if not lines:
            raise DomainError(
                code="EMPTY_ALLOCATION",
                message="Cannot approve an allocation plan with zero items.",
                status_code=422,
            )

        seen_lots: set[str] = set()
        for lot_id, _, qty in lines:
            if qty <= 0:
                raise DomainError(
                    code="INVALID_QUANTITY",
                    message="Allocation quantities must be positive.",
                    status_code=422,
                )
            if lot_id in seen_lots:
                raise DomainError(
                    code="DUPLICATE_LOT",
                    message=f"Duplicate lot_id '{lot_id}' in allocation.",
                    status_code=422,
                )
            seen_lots.add(lot_id)

        req_items_by_type: dict[str, ReliefRequestItem] = {
            ri.item_type: ri for ri in req.items
        }
        qty_by_type: dict[str, int] = {}
        for _, item_type, qty in lines:
            if item_type not in req_items_by_type:
                raise DomainError(
                    code="INVALID_ITEM_TYPE",
                    message=f"Item type '{item_type}' was not requested by relief request '{req.id}'.",
                    status_code=422,
                )
            qty_by_type[item_type] = qty_by_type.get(item_type, 0) + qty

        for item_type, total_qty in qty_by_type.items():
            ri = req_items_by_type[item_type]
            outstanding = ri.quantity_requested - ri.quantity_allocated
            if total_qty > outstanding:
                raise ConflictError(
                    code="EXCEEDS_OUTSTANDING_DEMAND",
                    message=f"Proposed quantity {total_qty} for '{item_type}' exceeds outstanding demand ({outstanding}).",
                )

        plan = AllocationPlan(
            request_id=req.id,
            recommendation_id=rec.id,
            status="approved",
            approved_by=payload.approved_by,
            notes=payload.notes,
        )
        db.add(plan)
        db.flush()

        touched_donation_ids: set[str] = set()
        for lot_id, item_type, qty in lines:
            lot = db.get(InventoryLot, lot_id)
            if lot is None:
                raise DomainError(
                    code="UNKNOWN_LOT",
                    message=f"Inventory lot '{lot_id}' not found.",
                    status_code=422,
                )
            if lot.item_type != item_type:
                raise DomainError(
                    code="LOT_ITEM_TYPE_MISMATCH",
                    message=f"Lot '{lot_id}' has item_type '{lot.item_type}', not '{item_type}'.",
                    status_code=422,
                )

            upd = db.execute(
                update(InventoryLot)
                .where(
                    InventoryLot.id == lot_id,
                    (
                        InventoryLot.verified_qty
                        - InventoryLot.reserved_qty
                        - InventoryLot.distributed_qty
                    )
                    >= qty,
                )
                .values(reserved_qty=InventoryLot.reserved_qty + qty)
            )
            if upd.rowcount != 1:
                raise ConflictError(
                    code="INSUFFICIENT_STOCK",
                    message=f"Insufficient available stock in lot '{lot_id}' for quantity {qty}.",
                )

            ri = req_items_by_type[item_type]
            ri.quantity_allocated += qty
            touched_donation_ids.add(lot.donation_id)

            db.add(
                AllocationItem(
                    allocation_plan_id=plan.id,
                    request_item_id=ri.id,
                    lot_id=lot_id,
                    item_type=item_type,
                    quantity=qty,
                )
            )
            db.add(
                InventoryMovement(
                    lot_id=lot_id,
                    allocation_plan_id=plan.id,
                    movement_type="reserved",
                    quantity_delta=qty,
                    actor=payload.approved_by,
                    reason="Allocation approved",
                )
            )

        if req.status in ("submitted", "in_review"):
            req.status = "approved"
        rec_upd = db.execute(
            update(AiRecommendation)
            .where(
                AiRecommendation.id == rec.id,
                AiRecommendation.status == "pending_review",
            )
            .values(
                status="modified" if payload.items_override is not None else "approved",
                review_notes=payload.notes,
            )
        )
        if rec_upd.rowcount != 1:
            raise ConflictError(
                code="RECOMMENDATION_ALREADY_REVIEWED",
                message=f"Recommendation '{recommendation_id}' was concurrently reviewed.",
            )

        # Advance donation to 'allocated' if all its lots have 0 available_qty
        for don_id in touched_donation_ids:
            don_lots = list(
                db.scalars(select(InventoryLot).where(InventoryLot.donation_id == don_id)).all()
            )
            if don_lots and all(
                (l.verified_qty - l.reserved_qty - l.distributed_qty) == 0 for l in don_lots
            ):
                don = db.get(Donation, don_id)
                if don is not None and don.status == "verified":
                    don.status = "allocated"

        record_audit_event(
            db,
            action="approved",
            entity_type="allocation_plan",
            entity_id=plan.id,
            actor=payload.approved_by,
            details={"request_id": req.id, "recommendation_id": rec.id},
        )
        db.commit()
        db.refresh(plan)
        return _plan_to_read(plan)
    except Exception:
        db.rollback()
        raise


def reject_recommendation(
    db: Session,
    recommendation_id: str,
    payload: RecommendationRejectRequest,
) -> AiRecommendationRead:
    _begin_immediate_if_needed(db)
    try:
        rec = db.get(AiRecommendation, recommendation_id)
        if rec is None:
            raise NotFoundError(f"Recommendation '{recommendation_id}' not found.")
        if rec.status != "pending_review":
            raise ConflictError(
                code="RECOMMENDATION_ALREADY_REVIEWED",
                message=f"Recommendation '{recommendation_id}' has status '{rec.status}' and cannot be rejected.",
            )

        rec_upd = db.execute(
            update(AiRecommendation)
            .where(
                AiRecommendation.id == rec.id,
                AiRecommendation.status == "pending_review",
            )
            .values(status="rejected", review_notes=payload.review_notes)
        )
        if rec_upd.rowcount != 1:
            raise ConflictError(
                code="RECOMMENDATION_ALREADY_REVIEWED",
                message=f"Recommendation '{recommendation_id}' was concurrently reviewed.",
            )
        record_audit_event(
            db,
            action="rejected",
            entity_type="ai_recommendation",
            entity_id=rec.id,
            actor=payload.reviewed_by,
            details={"request_id": rec.request_id},
        )
        db.commit()
        db.refresh(rec)
        return _rec_to_read(rec)
    except Exception:
        db.rollback()
        raise


def list_allocations(db: Session) -> list[AllocationPlanRead]:
    plans = list(
        db.scalars(
            select(AllocationPlan)
            .options(selectinload(AllocationPlan.items))
            .order_by(AllocationPlan.created_at.desc(), AllocationPlan.id.desc())
        ).all()
    )
    return [_plan_to_read(p) for p in plans]


def create_distribution(
    db: Session,
    payload: DistributionCreateRequest,
) -> DistributionRecordRead:
    _begin_immediate_if_needed(db)
    try:
        plan = db.get(AllocationPlan, payload.allocation_plan_id)
        if plan is None:
            raise NotFoundError(f"Allocation plan '{payload.allocation_plan_id}' not found.")
        if plan.status != "approved":
            raise ConflictError(
                code="ALLOCATION_NOT_APPROVED",
                message=f"Allocation plan '{plan.id}' has status '{plan.status}' and cannot be scheduled.",
            )

        dist = DistributionRecord(
            allocation_plan_id=plan.id,
            status="scheduled",
            carrier_label=payload.carrier_label,
            handoff_notes=payload.handoff_notes,
        )
        db.add(dist)
        db.flush()
        record_audit_event(
            db,
            action="created",
            entity_type="distribution_record",
            entity_id=dist.id,
            actor="coordinator",
            details={"allocation_plan_id": plan.id},
        )
        db.commit()
        db.refresh(dist)
        return _dist_to_read(dist)
    except IntegrityError as exc:
        db.rollback()
        raise ConflictError(
            code="DUPLICATE_ACTIVE_DISTRIBUTION",
            message=f"Allocation plan '{payload.allocation_plan_id}' already has an active distribution.",
        ) from exc
    except Exception:
        db.rollback()
        raise


def list_distributions(db: Session) -> list[DistributionRecordRead]:
    rows = list(
        db.scalars(
            select(DistributionRecord).order_by(
                DistributionRecord.created_at.desc(), DistributionRecord.id.desc()
            )
        ).all()
    )
    return [_dist_to_read(r) for r in rows]


def update_distribution_status(
    db: Session,
    distribution_id: str,
    payload: DistributionStatusUpdateRequest,
) -> DistributionRecordRead:
    _begin_immediate_if_needed(db)
    try:
        dist = db.get(DistributionRecord, distribution_id)
        if dist is None:
            raise NotFoundError(f"Distribution record '{distribution_id}' not found.")

        plan = db.scalar(
            select(AllocationPlan)
            .options(selectinload(AllocationPlan.items))
            .where(AllocationPlan.id == dist.allocation_plan_id)
        )
        if plan is None:
            raise NotFoundError(f"Allocation plan '{dist.allocation_plan_id}' not found.")

        req = db.scalar(
            select(ReliefRequest)
            .options(selectinload(ReliefRequest.items))
            .where(ReliefRequest.id == plan.request_id)
        )
        if req is None:
            raise NotFoundError(f"Relief request '{plan.request_id}' not found.")

        target = payload.status
        if dist.status == "scheduled" and target == "in_transit":
            if plan.status != "approved":
                raise ConflictError(
                    code="INVALID_ALLOCATION_STATUS",
                    message=f"Allocation plan '{plan.id}' has status '{plan.status}', expected 'approved'.",
                )
            dist.status = "in_transit"
            dist.dispatched_at = _utc_now()
            if payload.handoff_notes:
                dist.handoff_notes = payload.handoff_notes
            plan.status = "in_progress"
            if req.status != "completed":
                req.status = "dispatched"
            record_audit_event(
                db,
                action="dispatched",
                entity_type="distribution_record",
                entity_id=dist.id,
                actor="coordinator",
                details={"allocation_plan_id": plan.id, "request_id": req.id},
            )
        elif dist.status == "in_transit" and target == "delivered":
            if plan.status != "in_progress":
                raise ConflictError(
                    code="INVALID_ALLOCATION_STATUS",
                    message=f"Allocation plan '{plan.id}' has status '{plan.status}', expected 'in_progress'.",
                )
            dist.status = "delivered"
            dist.delivered_at = _utc_now()
            if payload.handoff_notes:
                dist.handoff_notes = payload.handoff_notes
            plan.status = "completed"

            for item in plan.items:
                upd = db.execute(
                    update(InventoryLot)
                    .where(
                        InventoryLot.id == item.lot_id,
                        InventoryLot.reserved_qty >= item.quantity,
                    )
                    .values(
                        reserved_qty=InventoryLot.reserved_qty - item.quantity,
                        distributed_qty=InventoryLot.distributed_qty + item.quantity,
                    )
                )
                if upd.rowcount != 1:
                    raise ConflictError(
                        code="INVALID_RESERVED_STOCK",
                        message=f"Lot '{item.lot_id}' lacks reserved stock for delivery.",
                    )
                db.add(
                    InventoryMovement(
                        lot_id=item.lot_id,
                        allocation_plan_id=plan.id,
                        movement_type="distributed",
                        quantity_delta=item.quantity,
                        actor="coordinator",
                        reason="Distribution delivered",
                    )
                )

            db.flush()
            # Mark request completed ONLY when all requested item quantities are delivered
            all_delivered = True
            for ri in req.items:
                delivered_sum = (
                    db.scalar(
                        select(func.coalesce(func.sum(AllocationItem.quantity), 0))
                        .join(AllocationPlan, AllocationItem.allocation_plan_id == AllocationPlan.id)
                        .where(
                            AllocationItem.request_item_id == ri.id,
                            AllocationPlan.status == "completed",
                        )
                    )
                    or 0
                )
                if delivered_sum < ri.quantity_requested:
                    all_delivered = False
                    break
            if all_delivered:
                req.status = "completed"

            record_audit_event(
                db,
                action="delivered",
                entity_type="distribution_record",
                entity_id=dist.id,
                actor="coordinator",
                details={"allocation_plan_id": plan.id, "request_id": req.id},
            )
        elif dist.status in ("scheduled", "in_transit") and target == "cancelled":
            if plan.status not in ("approved", "in_progress"):
                raise ConflictError(
                    code="INVALID_ALLOCATION_STATUS",
                    message=f"Allocation plan '{plan.id}' has status '{plan.status}' and cannot be cancelled.",
                )
            dist.status = "cancelled"
            if payload.handoff_notes:
                dist.handoff_notes = payload.handoff_notes
            _cancel_allocation_plan_internal(
                db, plan, req, reason=payload.handoff_notes or "Distribution cancelled"
            )
            record_audit_event(
                db,
                action="cancelled",
                entity_type="distribution_record",
                entity_id=dist.id,
                actor="coordinator",
                details={"allocation_plan_id": plan.id, "request_id": req.id},
            )
        else:
            raise ConflictError(
                code="INVALID_DISTRIBUTION_TRANSITION",
                message=f"Cannot transition distribution from '{dist.status}' to '{target}'.",
            )

        db.commit()
        db.refresh(dist)
        return _dist_to_read(dist)
    except Exception:
        db.rollback()
        raise


def _cancel_allocation_plan_internal(
    db: Session,
    plan: AllocationPlan,
    req: ReliefRequest,
    *,
    reason: str,
) -> None:
    """Shared atomic cancellation logic: release reserved stock, restore donations, validate invariants."""
    plan.status = "cancelled"
    touched_donation_ids: set[str] = set()

    for item in plan.items:
        upd = db.execute(
            update(InventoryLot)
            .where(
                InventoryLot.id == item.lot_id,
                InventoryLot.reserved_qty >= item.quantity,
            )
            .values(reserved_qty=InventoryLot.reserved_qty - item.quantity)
        )
        if upd.rowcount != 1:
            raise ConflictError(
                code="INVALID_RESERVED_STOCK",
                message=f"Lot '{item.lot_id}' lacks reserved stock for release.",
            )
        lot = db.get(InventoryLot, item.lot_id)
        if lot is not None:
            touched_donation_ids.add(lot.donation_id)

        db.add(
            InventoryMovement(
                lot_id=item.lot_id,
                allocation_plan_id=plan.id,
                movement_type="released",
                quantity_delta=-item.quantity,
                actor="coordinator",
                reason=reason[:255],
            )
        )
        ri = db.get(ReliefRequestItem, item.request_item_id)
        if ri is None or ri.quantity_allocated < item.quantity:
            raise ConflictError(
                code="INCONSISTENT_ALLOCATION_QTY",
                message="Request item allocated quantity is inconsistent with cancelled allocation.",
            )
        ri.quantity_allocated -= item.quantity

    # Restore donation status from 'allocated' to 'verified' if any lot now has available_qty > 0
    for don_id in touched_donation_ids:
        don_lots = list(
            db.scalars(select(InventoryLot).where(InventoryLot.donation_id == don_id)).all()
        )
        if any((l.verified_qty - l.reserved_qty - l.distributed_qty) > 0 for l in don_lots):
            don = db.get(Donation, don_id)
            if don is not None and don.status == "allocated":
                don.status = "verified"

    other_active = list(
        db.scalars(
            select(AllocationPlan).where(
                AllocationPlan.request_id == req.id,
                AllocationPlan.id != plan.id,
                AllocationPlan.status != "cancelled",
            )
        ).all()
    )
    if any(p.status == "in_progress" for p in other_active):
        req.status = "dispatched"
    elif any(p.status in ("approved", "completed") for p in other_active):
        req.status = "approved"
    else:
        req.status = "in_review"


def cancel_allocation(
    db: Session,
    allocation_id: str,
    *,
    reason: str = "Allocation cancelled",
) -> AllocationPlanRead:
    """Cancel an approved allocation plan that has not yet been delivered."""
    _begin_immediate_if_needed(db)
    try:
        plan = db.scalar(
            select(AllocationPlan)
            .options(selectinload(AllocationPlan.items))
            .where(AllocationPlan.id == allocation_id)
        )
        if plan is None:
            raise NotFoundError(f"Allocation plan '{allocation_id}' not found.")
        if plan.status != "approved":
            raise ConflictError(
                code="ALLOCATION_CANNOT_BE_CANCELLED",
                message=f"Allocation plan '{plan.id}' has status '{plan.status}' and cannot be cancelled directly.",
            )

        active_dist = db.scalar(
            select(DistributionRecord).where(
                DistributionRecord.allocation_plan_id == plan.id,
                DistributionRecord.status != "cancelled",
            )
        )
        if active_dist is not None:
            raise ConflictError(
                code="ACTIVE_DISTRIBUTION_EXISTS",
                message=f"Allocation plan '{plan.id}' has an active distribution '{active_dist.id}'; cancel the distribution instead.",
            )

        req = db.scalar(
            select(ReliefRequest)
            .options(selectinload(ReliefRequest.items))
            .where(ReliefRequest.id == plan.request_id)
        )
        if req is None:
            raise NotFoundError(f"Relief request '{plan.request_id}' not found.")

        _cancel_allocation_plan_internal(db, plan, req, reason=reason)
        record_audit_event(
            db,
            action="cancelled",
            entity_type="allocation_plan",
            entity_id=plan.id,
            actor="coordinator",
            details={"request_id": req.id},
        )
        db.commit()
        db.refresh(plan)
        return _plan_to_read(plan)
    except Exception:
        db.rollback()
        raise
