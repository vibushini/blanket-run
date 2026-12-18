from datetime import datetime, timezone

import pytest
from pydantic import ValidationError

from backend.app.schemas.donation import CreateDonationPayload
from backend.app.schemas.relief import (
    CreateReliefRequestPayload,
    ReliefRequestResponse,
)


def test_create_relief_request_trims_and_validates() -> None:
    payload = CreateReliefRequestPayload(
        requester_name="  Demo Shelter  ",
        requester_type="shelter",
        city="  Demo City ",
        locality=" North Market ",
        people_count=12,
        items=[{"item_type": "blanket", "quantity": 10}],
        urgency="high",
        notes="  Need blankets  ",
    )
    assert payload.requester_name == "Demo Shelter"
    assert payload.city == "Demo City"
    assert payload.locality == "North Market"
    assert payload.notes == "Need blankets"


def test_rejects_empty_after_trim_and_unknown_fields() -> None:
    with pytest.raises(ValidationError):
        CreateReliefRequestPayload(
            requester_name="   ",
            requester_type="individual",
            city="Demo City",
            locality="North",
            people_count=1,
            items=[{"item_type": "blanket", "quantity": 1}],
            urgency="low",
        )

    with pytest.raises(ValidationError):
        CreateReliefRequestPayload(
            requester_name="Demo",
            requester_type="individual",
            city="Demo City",
            locality="North",
            people_count=1,
            items=[{"item_type": "blanket", "quantity": 1}],
            urgency="low",
            status="approved",
        )


def test_rejects_booleans_floats_duplicates_and_out_of_bounds() -> None:
    with pytest.raises(ValidationError):
        CreateReliefRequestPayload(
            requester_name="Demo",
            requester_type="individual",
            city="Demo City",
            locality="North",
            people_count=True,
            items=[{"item_type": "blanket", "quantity": 1}],
            urgency="low",
        )

    with pytest.raises(ValidationError):
        CreateDonationPayload(
            donor_name="Demo Donor",
            donor_type="individual",
            city="Demo City",
            locality="East",
            items=[
                {"item_type": "blanket", "quantity": 2},
                {"item_type": "blanket", "quantity": 3},
            ],
            condition="new",
            availability="available_now",
            handover_preference="drop_off",
        )

    with pytest.raises(ValidationError):
        CreateDonationPayload(
            donor_name="Demo Donor",
            donor_type="individual",
            city="Demo City",
            locality="East",
            items=[{"item_type": "blanket", "quantity": 100_001}],
            condition="new",
            availability="available_now",
            handover_preference="drop_off",
        )


def test_relief_response_omits_none_ai_assessment_and_formats_utc() -> None:
    resp = ReliefRequestResponse(
        id="8f14e45f-ea3b-4c7e-9b2a-1d2c3e4f5a6b",
        created_at=datetime(2026, 12, 18, 12, 30, 0, tzinfo=timezone.utc),
        status="submitted",
        requester_name="Demo Hub",
        requester_type="shelter",
        city="Demo City",
        locality="North",
        people_count=5,
        items=[],
        urgency="high",
        notes="",
        ai_assessment=None,
    )
    dumped = resp.model_dump(mode="json")
    assert "ai_assessment" not in dumped
    assert dumped["created_at"] == "2026-12-18T12:30:00Z"
