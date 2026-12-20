from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from backend.app.core.errors import NotFoundError
from backend.app.models.inventory import InventoryLot
from backend.app.models.relief import ReliefRequest
from backend.app.schemas.matching import (
    LocationMatchScope,
    LotAllocationProposal,
    MatchStatus,
    MatchingRunResult,
    RequestMatchProposal,
    ResourceMatchBreakdown,
)

_URGENCY_TIER: dict[str, int] = {
    "critical": 4,
    "high": 3,
    "medium": 2,
    "low": 1,
}

_ELIGIBLE_REQUEST_STATUSES: tuple[str, ...] = (
    "submitted",
    "in_review",
    "approved",
    "dispatched",
)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _compute_priority_score(
    req: ReliefRequest,
    now: datetime,
) -> tuple[int, float]:
    tier = _URGENCY_TIER[req.urgency]
    age_hours = max(0.0, (now - _as_utc(req.created_at)).total_seconds() / 3600.0)
    total_outstanding = sum(
        max(0, item.quantity_requested - item.quantity_allocated) for item in req.items
    )
    # Bounded secondary components sum to <= 468.0 < 1000.0 so higher urgency
    # tier is never overridden by age, people_count, or item volume.
    score = (
        tier * 1000.0
        + min(req.people_count, 500) * 0.5
        + min(age_hours, 168.0) * 1.0
        + min(total_outstanding, 500) * 0.1
    )
    return tier, round(score, 2)


def _location_scope(
    req_city: str,
    req_locality: str,
    lot_city: str,
    lot_locality: str,
) -> tuple[int, LocationMatchScope]:
    same_city = req_city.strip().lower() == lot_city.strip().lower()
    same_locality = req_locality.strip().lower() == lot_locality.strip().lower()
    if same_city and same_locality:
        return 0, "same_locality"
    if same_city:
        return 1, "same_city"
    return 2, "nonlocal"


def run_deterministic_matching(
    db: Session,
    *,
    now: datetime | None = None,
) -> MatchingRunResult:
    """Read-only deterministic matching of eligible requests against verified lots.

    Uses loaded request and inventory data with an in-memory stock budget.
    Does not mutate inventory or double-count stock within a run.
    Concurrent database snapshot consistency is not guaranteed.
    """
    snapshot_at = _as_utc(now or datetime.now(timezone.utc))

    eligible_requests = list(
        db.scalars(
            select(ReliefRequest)
            .options(selectinload(ReliefRequest.items))
            .where(ReliefRequest.status.in_(_ELIGIBLE_REQUEST_STATUSES))
        ).all()
    )

    available_lots = list(
        db.scalars(
            select(InventoryLot).where(
                (
                    InventoryLot.verified_qty
                    - InventoryLot.reserved_qty
                    - InventoryLot.distributed_qty
                )
                > 0
            )
        ).all()
    )

    lot_budget: dict[str, int] = {lot.id: lot.available_qty for lot in available_lots}

    scored_requests: list[tuple[int, float, datetime, str, ReliefRequest]] = []
    for req in eligible_requests:
        if not any(
            item.quantity_requested > item.quantity_allocated
            for item in req.items
        ):
            continue
        tier, score = _compute_priority_score(req, snapshot_at)
        scored_requests.append((tier, score, _as_utc(req.created_at), req.id, req))

    scored_requests.sort(key=lambda entry: (-entry[0], -entry[1], entry[2], entry[3]))

    proposals: list[RequestMatchProposal] = []
    for rank, (_, score, _, _, req) in enumerate(scored_requests, start=1):
        item_breakdowns: list[ResourceMatchBreakdown] = []
        total_proposed = 0
        total_shortage = 0
        used_local = False
        used_nonlocal = False

        sorted_items = sorted(req.items, key=lambda i: i.item_type)
        for req_item in sorted_items:
            outstanding = max(
                0, req_item.quantity_requested - req_item.quantity_allocated
            )
            remaining = outstanding
            lot_proposals: list[LotAllocationProposal] = []

            if remaining > 0:
                candidate_lots = [
                    lot
                    for lot in available_lots
                    if lot.item_type == req_item.item_type
                    and lot_budget.get(lot.id, 0) > 0
                ]
                candidate_lots.sort(
                    key=lambda lot: (
                        _location_scope(
                            req.city, req.locality, lot.city, lot.locality
                        )[0],
                        _as_utc(lot.created_at),
                        lot.id,
                    )
                )

                for lot in candidate_lots:
                    if remaining <= 0:
                        break
                    avail = lot_budget[lot.id]
                    if avail <= 0:
                        continue
                    take = min(remaining, avail)
                    lot_budget[lot.id] = avail - take
                    remaining -= take

                    _, scope = _location_scope(
                        req.city, req.locality, lot.city, lot.locality
                    )
                    if scope == "nonlocal":
                        used_nonlocal = True
                    else:
                        used_local = True

                    lot_proposals.append(
                        LotAllocationProposal(
                            lot_id=lot.id,
                            item_type=req_item.item_type,
                            quantity=take,
                            lot_city=lot.city,
                            lot_locality=lot.locality,
                            location_scope=scope,
                        )
                    )

            proposed_qty = outstanding - remaining
            shortage_qty = remaining
            total_proposed += proposed_qty
            total_shortage += shortage_qty

            item_breakdowns.append(
                ResourceMatchBreakdown(
                    item_type=req_item.item_type,
                    requested_qty=req_item.quantity_requested,
                    already_allocated_qty=req_item.quantity_allocated,
                    outstanding_qty=outstanding,
                    proposed_qty=proposed_qty,
                    shortage_qty=shortage_qty,
                    lot_proposals=lot_proposals,
                )
            )

        if total_proposed == 0:
            match_status: MatchStatus = "unavailable"
        elif total_shortage == 0:
            match_status = "full"
        else:
            match_status = "partial"

        loc_note = (
            "local and nonlocal stock"
            if used_local and used_nonlocal
            else "local stock"
            if used_local
            else "nonlocal stock"
            if used_nonlocal
            else "no available stock"
        )
        explanation = (
            f"Proposal #{rank} ({req.urgency} urgency, score {score}): "
            f"{match_status} match using {loc_note}; "
            f"proposed {total_proposed} units, shortage {total_shortage} units."
        )

        proposals.append(
            RequestMatchProposal(
                request_id=req.id,
                declared_urgency=req.urgency,
                priority_rank=rank,
                priority_score=score,
                request_city=req.city,
                request_locality=req.locality,
                people_count=req.people_count,
                match_status=match_status,
                items=item_breakdowns,
                explanation=explanation,
            )
        )

    return MatchingRunResult(snapshot_at=snapshot_at, proposals=proposals)


def match_single_request(
    db: Session,
    request_id: str,
    *,
    now: datetime | None = None,
) -> RequestMatchProposal:
    """Return the deterministic match proposal for a single eligible request."""
    result = run_deterministic_matching(db, now=now)
    for proposal in result.proposals:
        if proposal.request_id == request_id:
            return proposal
    raise NotFoundError(
        f"Eligible relief request '{request_id}' not found for matching."
    )
