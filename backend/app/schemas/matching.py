from typing import Literal

from pydantic import BaseModel

from backend.app.schemas.common import (
    ResourceItemType,
    UTCDateTime,
    UrgencyLevel,
)

MatchStatus = Literal["full", "partial", "unavailable"]
LocationMatchScope = Literal["same_locality", "same_city", "nonlocal"]


class LotAllocationProposal(BaseModel):
    lot_id: str
    item_type: ResourceItemType
    quantity: int
    lot_city: str
    lot_locality: str
    location_scope: LocationMatchScope


class ResourceMatchBreakdown(BaseModel):
    item_type: ResourceItemType
    requested_qty: int
    already_allocated_qty: int
    outstanding_qty: int
    proposed_qty: int
    shortage_qty: int
    lot_proposals: list[LotAllocationProposal]


class RequestMatchProposal(BaseModel):
    is_proposal: Literal[True] = True
    source: Literal["deterministic_matcher"] = "deterministic_matcher"
    request_id: str
    declared_urgency: UrgencyLevel
    priority_rank: int
    priority_score: float
    request_city: str
    request_locality: str
    people_count: int
    match_status: MatchStatus
    items: list[ResourceMatchBreakdown]
    explanation: str


class MatchingRunResult(BaseModel):
    is_proposal: Literal[True] = True
    source: Literal["deterministic_matcher"] = "deterministic_matcher"
    snapshot_at: UTCDateTime
    proposals: list[RequestMatchProposal]
