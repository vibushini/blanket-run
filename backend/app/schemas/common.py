from datetime import datetime, timezone
from typing import Annotated, Literal

from pydantic import BeforeValidator, PlainSerializer, StringConstraints

RequesterType = Literal[
    "individual",
    "family",
    "shelter",
    "community_organization",
]

ResourceItemType = Literal[
    "blanket",
    "winter_coat",
    "thermal_wear",
    "winter_kit",
]

UrgencyLevel = Literal["low", "medium", "high", "critical"]

RequestStatus = Literal[
    "submitted",
    "in_review",
    "approved",
    "dispatched",
    "completed",
    "cancelled",
]

DonorType = Literal[
    "individual",
    "organization",
    "business",
    "community_group",
]

ResourceCondition = Literal["new", "gently_used"]

DonationAvailability = Literal[
    "available_now",
    "within_3_days",
    "within_7_days",
]

HandoverPreference = Literal["drop_off", "pickup_requested", "flexible"]

DonationStatus = Literal[
    "pledged",
    "received",
    "verified",
    "allocated",
    "cancelled",
]


def _reject_non_exact_int(value: object) -> int:
    if type(value) is not int:
        raise ValueError("Value must be an integer (booleans and floats are not allowed).")
    return value


StrictExactInt = Annotated[int, BeforeValidator(_reject_non_exact_int)]

RequiredNameStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=120),
]

RequiredLocationStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=80),
]

OptionalNotesStr = Annotated[
    str,
    StringConstraints(strip_whitespace=True, max_length=500),
]


def _serialize_utc_datetime(dt: datetime) -> str:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


UTCDateTime = Annotated[
    datetime,
    PlainSerializer(_serialize_utc_datetime, return_type=str, when_used="json"),
]
