from collections.abc import Generator
from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.orm import Session

from backend.app.db.session import get_db
from backend.app.main import app
from backend.app.models.audit import AuditEvent
from backend.app.models.relief import ReliefRequest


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
        "requester_name": "Demo Community Warming Hub",
        "requester_type": "shelter",
        "city": "Demo City",
        "locality": "North Market District",
        "people_count": 24,
        "items": [
            {"item_type": "blanket", "quantity": 30},
            {"item_type": "winter_kit", "quantity": 12},
        ],
        "urgency": "high",
        "notes": "Overnight shelter capacity increased.",
    }
    base.update(overrides)
    return base


def test_create_relief_request_success(
    api_client: TestClient, db_session: Session
) -> None:
    response = api_client.post("/api/requests", json=_valid_payload())
    assert response.status_code == 201

    body = response.json()
    uuid.UUID(body["id"], version=4)
    assert body["status"] == "submitted"
    assert body["created_at"].endswith("Z")
    assert body["urgency"] == "high"
    assert "ai_assessment" not in body
    assert body["items"] == [
        {"item_type": "blanket", "quantity": 30},
        {"item_type": "winter_kit", "quantity": 12},
    ]

    db_req = db_session.get(ReliefRequest, body["id"])
    assert db_req is not None
    assert len(db_req.items) == 2
    assert all(item.quantity_allocated == 0 for item in db_req.items)

    events = db_session.query(AuditEvent).filter_by(entity_id=body["id"]).all()
    assert len(events) == 1
    assert events[0].action == "created"


def test_list_relief_requests_empty_and_newest_first(
    api_client: TestClient, db_session: Session
) -> None:
    empty_resp = api_client.get("/api/requests")
    assert empty_resp.status_code == 200
    assert empty_resp.json() == []

    first = api_client.post(
        "/api/requests", json=_valid_payload(requester_name="First")
    ).json()
    second = api_client.post(
        "/api/requests", json=_valid_payload(requester_name="Second")
    ).json()

    # Ensure deterministic ordering even within same second
    first_row = db_session.get(ReliefRequest, first["id"])
    assert first_row is not None
    first_row.created_at = datetime.now(timezone.utc) - timedelta(minutes=5)
    db_session.commit()

    list_resp = api_client.get("/api/requests")
    assert list_resp.status_code == 200
    items = list_resp.json()
    assert [item["id"] for item in items] == [second["id"], first["id"]]


def test_get_relief_request_by_id_and_404(api_client: TestClient) -> None:
    created = api_client.post("/api/requests", json=_valid_payload()).json()

    get_resp = api_client.get(f"/api/requests/{created['id']}")
    assert get_resp.status_code == 200
    assert get_resp.json()["id"] == created["id"]

    not_found = api_client.get(f"/api/requests/{uuid.uuid4()}")
    assert not_found.status_code == 404


def test_create_validation_errors_and_server_field_rejection(
    api_client: TestClient,
) -> None:
    assert api_client.post("/api/requests", json={}).status_code == 422
    assert (
        api_client.post(
            "/api/requests",
            json=_valid_payload(
                items=[
                    {"item_type": "blanket", "quantity": 1},
                    {"item_type": "blanket", "quantity": 2},
                ]
            ),
        ).status_code
        == 422
    )
    for forbidden in (
        {"id": str(uuid.uuid4())},
        {"status": "approved"},
        {"created_at": "2026-12-18T12:00:00Z"},
    ):
        assert (
            api_client.post("/api/requests", json=_valid_payload(**forbidden)).status_code
            == 422
        )


def test_status_transitions_idempotency_and_prohibited_actions(
    api_client: TestClient, db_session: Session
) -> None:
    created = api_client.post("/api/requests", json=_valid_payload()).json()
    req_id = created["id"]

    # submitted -> in_review
    r1 = api_client.patch(
        f"/api/requests/{req_id}/status", json={"status": "in_review"}
    )
    assert r1.status_code == 200
    assert r1.json()["status"] == "in_review"

    # Idempotent repeat does not add duplicate audit event
    r2 = api_client.patch(
        f"/api/requests/{req_id}/status", json={"status": "in_review"}
    )
    assert r2.status_code == 200
    assert (
        db_session.query(AuditEvent)
        .filter_by(entity_id=req_id, action="status_changed")
        .count()
        == 1
    )

    # in_review -> cancelled
    r3 = api_client.patch(
        f"/api/requests/{req_id}/status", json={"status": "cancelled"}
    )
    assert r3.status_code == 200
    assert r3.json()["status"] == "cancelled"

    # Cannot reopen cancelled -> 409 Conflict
    r4 = api_client.patch(
        f"/api/requests/{req_id}/status", json={"status": "in_review"}
    )
    assert r4.status_code == 409

    # Prevent direct approval, dispatch, completion -> 422
    for blocked in ("approved", "dispatched", "completed", "submitted"):
        assert (
            api_client.patch(
                f"/api/requests/{req_id}/status", json={"status": blocked}
            ).status_code
            == 422
        )


def test_atomic_rollback_when_audit_write_fails(
    api_client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    def _boom(*args: object, **kwargs: object) -> None:
        raise RuntimeError("Simulated audit failure")

    monkeypatch.setattr(
        "backend.app.services.relief_service.record_audit_event", _boom
    )

    with pytest.raises(RuntimeError, match="Simulated audit failure"):
        api_client.post("/api/requests", json=_valid_payload())

    assert db_session.query(ReliefRequest).count() == 0
    assert db_session.query(AuditEvent).count() == 0
