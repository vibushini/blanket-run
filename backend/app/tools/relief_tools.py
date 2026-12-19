from dataclasses import dataclass, field
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session
from strands import tool

from backend.app.models.inventory import InventoryLot
from backend.app.schemas.matching import MatchingRunResult, RequestMatchProposal
from backend.app.services.matching_service import run_deterministic_matching


@dataclass(frozen=True)
class InventorySummaryItem:
    item_type: str
    city: str
    locality: str
    available_qty: int
    lot_count: int


@dataclass(frozen=True)
class MatchingContext:
    """Immutable, precomputed snapshot for read-only Strands agent tools."""

    matching_result: MatchingRunResult
    inventory_summary: tuple[InventorySummaryItem, ...]
    proposals_by_request_id: dict[str, RequestMatchProposal]


class ToolBudgetExceededError(RuntimeError):
    """Raised when an agent exceeds its per-run read-only tool call budget."""


@dataclass
class ToolUsageTracker:
    """Tracks tool invocations within a single bounded agent run."""

    max_calls: int = 6
    calls: list[str] = field(default_factory=list)

    def record(self, tool_name: str) -> bool:
        if len(self.calls) >= self.max_calls:
            raise ToolBudgetExceededError(
                f"Tool call budget exceeded ({self.max_calls} max calls)."
            )
        self.calls.append(tool_name)
        return True


def build_matching_context(
    db: Session,
    *,
    max_requests: int = 10,
) -> MatchingContext:
    """Build an immutable matching snapshot without exposing PII or notes."""
    full_result = run_deterministic_matching(db)
    bounded_proposals = full_result.proposals[:max_requests]
    bounded_result = MatchingRunResult(
        snapshot_at=full_result.snapshot_at,
        proposals=bounded_proposals,
    )

    lots = list(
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
    grouped: dict[tuple[str, str, str], list[int]] = {}
    for lot in lots:
        key = (lot.item_type, lot.city, lot.locality)
        grouped.setdefault(key, []).append(lot.available_qty)

    summary_items = tuple(
        InventorySummaryItem(
            item_type=item_type,
            city=city,
            locality=locality,
            available_qty=sum(qtys),
            lot_count=len(qtys),
        )
        for (item_type, city, locality), qtys in sorted(grouped.items())
    )

    return MatchingContext(
        matching_result=bounded_result,
        inventory_summary=summary_items,
        proposals_by_request_id={p.request_id: p for p in bounded_proposals},
    )


def build_read_only_tools(
    context: MatchingContext,
    tracker: ToolUsageTracker,
) -> list[Any]:
    """Create narrowly scoped, read-only Strands @tool functions bound to an immutable snapshot."""

    @tool
    def get_eligible_requests_summary() -> dict[str, Any]:
        """Return anonymized summaries of eligible relief requests (ID, urgency, location, people count, priority)."""
        tracker.record("get_eligible_requests_summary")
        return {
            "snapshot_at": context.matching_result.snapshot_at.isoformat(),
            "requests": [
                {
                    "request_id": p.request_id,
                    "declared_urgency": p.declared_urgency,
                    "priority_rank": p.priority_rank,
                    "priority_score": p.priority_score,
                    "city": p.request_city,
                    "locality": p.request_locality,
                    "people_count": p.people_count,
                    "match_status": p.match_status,
                }
                for p in context.matching_result.proposals
            ],
        }

    @tool
    def get_available_inventory_summary() -> dict[str, Any]:
        """Return available verified physical inventory grouped by item_type, city, and locality."""
        tracker.record("get_available_inventory_summary")
        return {
            "snapshot_at": context.matching_result.snapshot_at.isoformat(),
            "inventory": [
                {
                    "item_type": item.item_type,
                    "city": item.city,
                    "locality": item.locality,
                    "available_qty": item.available_qty,
                    "lot_count": item.lot_count,
                }
                for item in context.inventory_summary
            ],
        }

    @tool
    def get_deterministic_matching_proposals(request_id: str | None = None) -> dict[str, Any]:
        """Return deterministic matching proposals for all eligible requests or a specific request_id."""
        tracker.record("get_deterministic_matching_proposals")
        if request_id is not None:
            prop = context.proposals_by_request_id.get(request_id)
            if prop is None:
                return {"error": f"Unknown or ineligible request_id: {request_id}"}
            return {"proposal": prop.model_dump(mode="json")}
        return {
            "snapshot_at": context.matching_result.snapshot_at.isoformat(),
            "proposals": [p.model_dump(mode="json") for p in context.matching_result.proposals],
        }

    @tool
    def get_outstanding_demand_and_shortages() -> dict[str, Any]:
        """Return item-level outstanding demand, proposed quantities, and shortages per eligible request."""
        tracker.record("get_outstanding_demand_and_shortages")
        return {
            "snapshot_at": context.matching_result.snapshot_at.isoformat(),
            "demand": [
                {
                    "request_id": p.request_id,
                    "match_status": p.match_status,
                    "items": [
                        {
                            "item_type": item.item_type,
                            "requested_qty": item.requested_qty,
                            "already_allocated_qty": item.already_allocated_qty,
                            "outstanding_qty": item.outstanding_qty,
                            "proposed_qty": item.proposed_qty,
                            "shortage_qty": item.shortage_qty,
                        }
                        for item in p.items
                    ],
                }
                for p in context.matching_result.proposals
            ],
        }

    return [
        get_eligible_requests_summary,
        get_available_inventory_summary,
        get_deterministic_matching_proposals,
        get_outstanding_demand_and_shortages,
    ]
