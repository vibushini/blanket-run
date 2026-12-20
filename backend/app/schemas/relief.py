from typing import Any, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_serializer,
)

from backend.app.schemas.common import (
    OptionalNotesStr,
    RequestStatus,
    RequesterType,
    RequiredLocationStr,
    RequiredNameStr,
    ResourceItemType,
    StrictExactInt,
    UTCDateTime,
    UrgencyLevel,
)


class ReliefRequestItemCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    item_type: ResourceItemType
    quantity: StrictExactInt = Field(..., ge=1, le=100_000)


class ReliefRequestItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    item_type: ResourceItemType
    quantity: int = Field(..., validation_alias="quantity_requested")


class CreateReliefRequestPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    requester_name: RequiredNameStr
    requester_type: RequesterType
    city: RequiredLocationStr
    locality: RequiredLocationStr
    people_count: StrictExactInt = Field(..., ge=1, le=10_000)
    items: list[ReliefRequestItemCreate] = Field(..., min_length=1, max_length=4)
    urgency: UrgencyLevel
    notes: OptionalNotesStr = ""

    @field_validator("items")
    @classmethod
    def reject_duplicate_item_types(
        cls, items: list[ReliefRequestItemCreate]
    ) -> list[ReliefRequestItemCreate]:
        seen: set[str] = set()
        for item in items:
            if item.item_type in seen:
                raise ValueError(f"Duplicate item_type '{item.item_type}' is not allowed.")
            seen.add(item.item_type)
        return items


class ReliefRequestStatusUpdatePayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["in_review", "cancelled"]


class ProvisionalAiAssessment(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    assessed_urgency: UrgencyLevel | None = None
    rationale: str | None = None
    assessed_at: UTCDateTime | None = None


class ReliefRequestResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    created_at: UTCDateTime
    status: RequestStatus
    requester_name: str
    requester_type: RequesterType
    city: str
    locality: str
    people_count: int
    items: list[ReliefRequestItemResponse]
    urgency: UrgencyLevel
    notes: str
    ai_assessment: ProvisionalAiAssessment | None = None

    @model_serializer(mode="wrap")
    def _omit_none_ai_assessment(self, handler: Any):
        data: dict[str, Any] = handler(self)
        if data.get("ai_assessment") is None:
            data.pop("ai_assessment", None)
        return data
