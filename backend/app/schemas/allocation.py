from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from backend.app.schemas.common import ResourceItemType, UTCDateTime

AllocationPlanStatus = Literal["approved", "in_progress", "completed", "cancelled"]
DistributionStatus = Literal["scheduled", "in_transit", "delivered", "cancelled"]


class AllocationItemOverride(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lot_id: str = Field(min_length=1, max_length=36)
    item_type: ResourceItemType
    quantity: StrictInt = Field(gt=0, le=100_000)


class RecommendationApproveRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    approved_by: str = Field(default="coordinator", min_length=1, max_length=80)
    notes: str = Field(default="", max_length=500)
    items_override: list[AllocationItemOverride] | None = None


class RecommendationRejectRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reviewed_by: str = Field(default="coordinator", min_length=1, max_length=80)
    review_notes: str = Field(default="", max_length=500)


class AllocationItemRead(BaseModel):
    id: str
    request_item_id: str
    lot_id: str
    item_type: ResourceItemType
    quantity: int


class AllocationPlanRead(BaseModel):
    id: str
    request_id: str
    recommendation_id: str | None = None
    status: AllocationPlanStatus
    approved_by: str
    notes: str
    items: list[AllocationItemRead]
    created_at: UTCDateTime
    updated_at: UTCDateTime


class DistributionCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    allocation_plan_id: str = Field(min_length=1, max_length=36)
    carrier_label: str = Field(min_length=1, max_length=120)
    handoff_notes: str = Field(default="", max_length=500)


class DistributionStatusUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["in_transit", "delivered", "cancelled"]
    handoff_notes: str = Field(default="", max_length=500)


class DistributionRecordRead(BaseModel):
    id: str
    allocation_plan_id: str
    status: DistributionStatus
    carrier_label: str
    handoff_notes: str
    dispatched_at: UTCDateTime | None = None
    delivered_at: UTCDateTime | None = None
    created_at: UTCDateTime
    updated_at: UTCDateTime
