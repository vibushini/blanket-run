from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.app.schemas.common import (
    DonationAvailability,
    DonationStatus,
    DonorType,
    HandoverPreference,
    OptionalNotesStr,
    RequiredLocationStr,
    RequiredNameStr,
    ResourceCondition,
    ResourceItemType,
    StrictExactInt,
    UTCDateTime,
)


class DonationItemCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_type: ResourceItemType
    quantity: StrictExactInt = Field(..., ge=1, le=100_000)


class DonationItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_type: ResourceItemType
    quantity: int = Field(..., validation_alias="quantity_pledged")


class CreateDonationPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    donor_name: RequiredNameStr
    donor_type: DonorType
    city: RequiredLocationStr
    locality: RequiredLocationStr
    items: list[DonationItemCreate] = Field(..., min_length=1, max_length=4)
    condition: ResourceCondition
    availability: DonationAvailability
    handover_preference: HandoverPreference
    notes: OptionalNotesStr = ""

    @field_validator("items")
    @classmethod
    def reject_duplicate_item_types(
        cls, items: list[DonationItemCreate]
    ) -> list[DonationItemCreate]:
        seen: set[str] = set()
        for item in items:
            if item.item_type in seen:
                raise ValueError(f"Duplicate item_type '{item.item_type}' is not allowed.")
            seen.add(item.item_type)
        return items


class DonationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    created_at: UTCDateTime
    updated_at: UTCDateTime
    status: DonationStatus
    donor_name: str
    donor_type: DonorType
    city: str
    locality: str
    items: list[DonationItemResponse]
    condition: ResourceCondition
    availability: DonationAvailability
    handover_preference: HandoverPreference
    notes: str
