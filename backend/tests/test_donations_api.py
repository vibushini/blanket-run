from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.main import app
from backend.app.models.audit import AuditEvent
from backend.app.models.donation import Donation, DonationItem


@pytest.fixture()
def api_client(db_session: Session) -> Generator[TestClient, None, None]:
    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.clear()


def _valid_payload(**overrides: object) -> dict[str, object]:
    base: dict[str, object] = {
        "donor_name": "Demo Neighborhood Coat Drive",
        "donor_type": "community_group",
        "city": "Demo City",
        "locality": "Central East District",
        "items": [
            {"item_type": "winter_coat", "quantity": 15},
            {"item_type": "blanket", "quantity": 20},
        ],
        "condition": "gently_used",
        "availability": "within_3_days",
        "handover_preference": "drop_off",
        "notes": "Adult coat size range M-XL, boxed and clean.",
    }
    base.update(overrides)
    return base


def test_create_donation_success(
    api_client: TestClient, db_session: Session
) -> None:
    response = api_client.post("/api/donations", json=_valid_payload())
    assert response.status_code == 201

    body = response.json()
    assert uuid.UUID(body["id"]).version == 4
    assert body["status"] == "pledged"
    assert body["created_at"].endswith("Z")
    assert body["updated_at"].endswith("Z")
    assert body["items"] == [
        {"item_type": "winter_coat", "quantity": 15, "quantity_verified": None},
        {"item_type": "blanket", "quantity": 20, "quantity_verified": None},
    ]
    assert body["received_at"] is None
    assert body["verified_at"] is None

    db_donation = db_session.get(Donation, body["id"])
    assert db_donation is not None
    assert db_donation.received_at is None
    assert db_donation.verified_at is None
    assert all(item.quantity_verified is None for item in db_donation.items)

    events = db_session.query(AuditEvent).filter_by(entity_id=body["id"]).all()
    assert len(events) == 1
    assert events[0].action == "created"
    assert events[0].entity_type == "donation"


def test_list_donations_empty_and_newest_first(
    api_client: TestClient, db_session: Session
) -> None:
    empty_resp = api_client.get("/api/donations")
    assert empty_resp.status_code == 200
    assert empty_resp.json() == []

    first = api_client.post(
        "/api/donations", json=_valid_payload(donor_name="First Donor")
    ).json()
    second = api_client.post(
        "/api/donations", json=_valid_payload(donor_name="Second Donor")
    ).json()

    first_row = db_session.get(Donation, first["id"])
    assert first_row is not None
    first_row.created_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db_session.commit()

    list_resp = api_client.get("/api/donations")
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert [item["id"] for item in items] == [second["id"], first["id"]]


def test_get_donation_by_id_and_404(api_client: TestClient) -> None:
    created = api_client.post("/api/donations", json=_valid_payload()).json()

    get_resp = api_client.get(f"/api/donations/{created['id']}")
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == created["id"]

    not_found = api_client.get(f"/api/donations/{uuid.uuid4()}")
    assert not_found.status_code == 404


def test_donation_validation_and_server_field_rejection(
    api_client: TestClient,
) -> None:
    assert (
        api_client.post(
            "/api/donations",
            json=_valid_payload(items=[{"item_type": "blanket", "quantity": 0}]),
        ).status_code
        == 422
    )
    assert (
        api_client.post(
            "/api/donations",
            json=_valid_payload(
                items=[
                    {"item_type": "blanket", "quantity": 1},
                    {"item_type": "blanket", "quantity": 2},
                ]
            ),
        ).status_code
        == 422
    )
    assert (
        api_client.post(
            "/api/donations", json=_valid_payload(condition="damaged")
        ).status_code
        == 422
    )
    for forbidden in (
        {"id": str(uuid.uuid4())},
        {"status": "verified"},
        {"created_at": "2026-12-18T12:00:00Z"},
        {"extra_field": "nope"},
    ):
        assert (
            api_client.post("/api/donations", json=_valid_payload(**forbidden)).status_code
            == 422
        )


def test_donation_atomic_rollback_when_audit_fails(
    api_client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _boom(*args: object, **kwargs: object) -> None:
        raise RuntimeError("Simulated audit failure")

    monkeypatch.setattr(
        "backend.app.services.donation_service.record_audit_event", _boom
    )

    with pytest.raises(RuntimeError, match="Simulated audit failure"):
        api_client.post("/api/donations", json=_valid_payload())

    assert db_session.query(Donation).count() == 0
    assert db_session.query(DonationItem).count() == 0
    assert db_session.query(AuditEvent).count() == 0
