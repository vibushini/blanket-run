from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import uuid

from fastapi.testclient import TestClient
import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.db.session import (
    create_db_engine,
    get_db,
    get_session_factory,
    init_db,
)
from backend.app.main import app
from backend.app.models.audit import AuditEvent
from backend.app.models.inventory import InventoryLot, InventoryMovement
from backend.app.schemas.donation import DonationStatusUpdatePayload
from backend.app.services.donation_service import update_donation_status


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


def _create_pledged_donation(api_client: TestClient) -> dict:
    resp = api_client.post(
        "/api/donations",
        json={
            "donor_name": "Demo Coat Drive",
            "donor_type": "community_group",
            "city": "Demo City",
            "locality": "East District",
            "items": [
                {"item_type": "blanket", "quantity": 10},
                {"item_type": "winter_coat", "quantity": 5},
            ],
            "condition": "new",
            "availability": "available_now",
            "handover_preference": "drop_off",
            "notes": "",
        },
    )
    assert resp.status_code == 201
    return resp.json()


def test_empty_inventory_returns_all_categories_with_zeros(
    api_client: TestClient,
) -> None:
    resp = api_client.get("/api/inventory")
    assert resp.status_code == 200
    body = resp.json()
    assert len(body["categories"]) == 4
    assert all(c["available_qty"] == 0 for c in body["categories"])
    assert body["totals"]["available_qty"] == 0
    assert api_client.get("/api/inventory/lots").json() == []


def test_pledged_and_received_excluded_from_available_stock(
    api_client: TestClient,
) -> None:
    don = _create_pledged_donation(api_client)
    inv1 = api_client.get("/api/inventory").json()
    assert inv1["totals"]["pledged_qty"] == 15
    assert inv1["totals"]["available_qty"] == 0
    assert inv1["donation_status_counts"]["pledged"] == 1

    # pledged -> received
    r_rec = api_client.patch(
        f"/api/donations/{don['id']}/status", json={"status": "received"}
    )
    assert r_rec.status_code == 200
    assert r_rec.json()["received_at"] is not None

    inv2 = api_client.get("/api/inventory").json()
    assert inv2["totals"]["pledged_qty"] == 0
    assert inv2["totals"]["received_unverified_qty"] == 15
    assert inv2["totals"]["available_qty"] == 0


def test_partial_verification_creates_lots_only_for_positive_qty_and_is_idempotent(
    api_client: TestClient, db_session: Session
) -> None:
    don = _create_pledged_donation(api_client)
    don_id = don["id"]
    api_client.patch(f"/api/donations/{don_id}/status", json={"status": "received"})

    verify_payload = {
        "status": "verified",
        "verified_items": [
            {"item_type": "blanket", "quantity_verified": 7},
            {"item_type": "winter_coat", "quantity_verified": 0},
        ],
    }
    r_ver = api_client.patch(f"/api/donations/{don_id}/status", json=verify_payload)
    assert r_ver.status_code == 200
    assert r_ver.json()["status"] == "verified"
    assert r_ver.json()["verified_at"] is not None

    lots = api_client.get("/api/inventory/lots").json()
    assert len(lots) == 1
    assert lots[0]["item_type"] == "blanket"
    assert lots[0]["available_qty"] == 7

    # Identical repeated verification is idempotent
    r_repeat = api_client.patch(f"/api/donations/{don_id}/status", json=verify_payload)
    assert r_repeat.status_code == 200
    assert db_session.query(InventoryLot).count() == 1

    # Conflicting repeated verification -> 409
    r_conflict = api_client.patch(
        f"/api/donations/{don_id}/status",
        json={
            "status": "verified",
            "verified_items": [{"item_type": "blanket", "quantity_verified": 8}],
        },
    )
    assert r_conflict.status_code == 409


def test_invalid_transitions_and_verification_validation(
    api_client: TestClient,
) -> None:
    don = _create_pledged_donation(api_client)
    don_id = don["id"]

    # Cannot jump pledged -> verified
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [{"item_type": "blanket", "quantity_verified": 5}],
            },
        ).status_code
        == 409
    )

    # Cannot manually set allocated -> 422
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status", json={"status": "allocated"}
        ).status_code
        == 422
    )

    api_client.patch(f"/api/donations/{don_id}/status", json={"status": "received"})

    # Exceeds pledged -> 409
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [{"item_type": "blanket", "quantity_verified": 11}],
            },
        ).status_code
        == 409
    )

    # Unknown item type -> 409
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [{"item_type": "winter_kit", "quantity_verified": 1}],
            },
        ).status_code
        == 409
    )

    # All zero verified -> 409
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [{"item_type": "blanket", "quantity_verified": 0}],
            },
        ).status_code
        == 409
    )

    # Negative or duplicate -> 422
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [{"item_type": "blanket", "quantity_verified": -1}],
            },
        ).status_code
        == 422
    )
    assert (
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [
                    {"item_type": "blanket", "quantity_verified": 1},
                    {"item_type": "blanket", "quantity_verified": 2},
                ],
            },
        ).status_code
        == 422
    )

    # Unknown donation -> 404
    assert (
        api_client.patch(
            f"/api/donations/{uuid.uuid4()}/status", json={"status": "received"}
        ).status_code
        == 404
    )


def test_reserved_and_distributed_reduce_available_and_db_invariant(
    api_client: TestClient, db_session: Session
) -> None:
    don = _create_pledged_donation(api_client)
    don_id = don["id"]
    api_client.patch(f"/api/donations/{don_id}/status", json={"status": "received"})
    api_client.patch(
        f"/api/donations/{don_id}/status",
        json={
            "status": "verified",
            "verified_items": [{"item_type": "blanket", "quantity_verified": 10}],
        },
    )

    lot = db_session.query(InventoryLot).first()
    assert lot is not None
    lot.reserved_qty = 4
    lot.distributed_qty = 3
    db_session.commit()

    inv = api_client.get("/api/inventory").json()
    assert inv["totals"]["verified_qty"] == 10
    assert inv["totals"]["reserved_qty"] == 4
    assert inv["totals"]["distributed_qty"] == 3
    assert inv["totals"]["available_qty"] == 3

    lot.reserved_qty = 8
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_verification_atomic_rollback_on_audit_failure(
    api_client: TestClient, db_session: Session, monkeypatch: pytest.MonkeyPatch
) -> None:
    don = _create_pledged_donation(api_client)
    don_id = don["id"]
    api_client.patch(f"/api/donations/{don_id}/status", json={"status": "received"})

    def _boom(*args: object, **kwargs: object) -> None:
        raise RuntimeError("Simulated audit failure")

    monkeypatch.setattr(
        "backend.app.services.donation_service.record_audit_event", _boom
    )

    with pytest.raises(RuntimeError, match="Simulated audit failure"):
        api_client.patch(
            f"/api/donations/{don_id}/status",
            json={
                "status": "verified",
                "verified_items": [{"item_type": "blanket", "quantity_verified": 5}],
            },
        )

    assert db_session.query(InventoryLot).count() == 0
    assert db_session.query(InventoryMovement).count() == 0
    assert api_client.get(f"/api/donations/{don_id}").json()["status"] == "received"


def test_concurrent_verification_independent_sessions(tmp_path: Path) -> None:
    db_file = tmp_path / "concurrent.db"
    engine = create_db_engine(f"sqlite:///{db_file.as_posix()}")
    init_db(engine_override=engine)
    session_factory = get_session_factory(engine_override=engine)

    with session_factory() as setup_db:
        from backend.app.schemas.donation import CreateDonationPayload
        from backend.app.services.donation_service import create_donation

        created = create_donation(
            setup_db,
            CreateDonationPayload(
                donor_name="Concurrent Donor",
                donor_type="individual",
                city="Demo City",
                locality="North",
                items=[{"item_type": "blanket", "quantity": 10}],
                condition="new",
                availability="available_now",
                handover_preference="drop_off",
                notes="",
            ),
        )
        update_donation_status(
            setup_db, created.id, DonationStatusUpdatePayload(status="received")
        )
        don_id = created.id

    def _verify_worker() -> str:
        with session_factory() as worker_db:
            update_donation_status(
                worker_db,
                don_id,
                DonationStatusUpdatePayload(
                    status="verified",
                    verified_items=[{"item_type": "blanket", "quantity_verified": 10}],
                ),
            )
            return "ok"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: _verify_worker(), range(2)))

    assert results == ["ok", "ok"]
    with session_factory() as check_db:
        assert check_db.query(InventoryLot).count() == 1
        assert (
            check_db.query(AuditEvent)
            .filter_by(entity_id=don_id, action="verified")
            .count()
            == 1
        )
    engine.dispose()
