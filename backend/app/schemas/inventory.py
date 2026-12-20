from pydantic import BaseModel, ConfigDict

from backend.app.schemas.common import (
    ResourceCondition,
    ResourceItemType,
    UTCDateTime,
)


class InventoryCategorySummary(BaseModel):
    item_type: ResourceItemType
    pledged_qty: int
    received_unverified_qty: int
    verified_qty: int
    reserved_qty: int
    distributed_qty: int
    available_qty: int


class InventoryTotals(BaseModel):
    pledged_qty: int
    received_unverified_qty: int
    verified_qty: int
    reserved_qty: int
    distributed_qty: int
    available_qty: int


class DonationStatusCounts(BaseModel):
    pledged: int
    received: int
    verified: int
    allocated: int
    cancelled: int


class InventorySummaryResponse(BaseModel):
    categories: list[InventoryCategorySummary]
    totals: InventoryTotals
    donation_status_counts: DonationStatusCounts


class InventoryLotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    donation_id: str
    donation_item_id: str
    item_type: ResourceItemType
    condition: ResourceCondition
    city: str
    locality: str
    verified_qty: int
    reserved_qty: int
    distributed_qty: int
    available_qty: int
    created_at: UTCDateTime
    updated_at: UTCDateTime
