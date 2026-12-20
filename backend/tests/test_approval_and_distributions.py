from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from backend.app.models.donation import Donation, DonationItem
from backend.app.models.inventory import InventoryLot
from backend.app.models.relief import ReliefRequest, ReliefRequestItem
from backend.app.services.recommendation_service import generate_recommendations


def _seed_scenario(
    db: Session,
    *,
    requested_qty: int = 10,
    verified_qty: int = 10,
) -> tuple[ReliefRequest, InventoryLot, str]:
    req = ReliefRequest(
        requester_name="Demo Shelter",
        requester_type="shelter",
        city="Demo City",
        locality="North",
        people_count=20,
        urgency="high",
        status="submitted",
        notes="",
        items=[
            ReliefRequestItem(
                item_type="blanket",
                quantity_requested=requested_qty,
                quantity_allocated=0,
            )
        ],
    )
    don = Donation(
        donor_name="Demo Donor",
        donor_type="individual",
        city="Demo City",
        locality="North",
        condition="new",
        availability="available_now",
        handover_preference="drop_off",
        notes="",
        status="verified",
    )
    db.add_all([req, don])
    db.flush()
    d_item = DonationItem(
        donation_id=don.id,
        item_type="blanket",
        quantity_pledged=verified_qty,
        quantity_verified=verified_qty,
    )
    db.add(d_item)
    db.flush()
    lot = InventoryLot(
        donation_id=don.id,
        donation_item_id=d_item.id,
        item_type="blanket",
        condition="new",
        city="Demo City",
        locality="North",
        verified_qty=verified_qty,
        reserved_qty=0,
        distributed_qty=0,
    )
    db.add(lot)
    db.commit()

    rec_res = generate_recommendations(db, ai_enabled=False)
    rec_id = rec_res.recommendations[0].id
    return req, lot, rec_id


def test_approve_reserve_distribute_and_complete_lifecycle(
    client: TestClient, db_session: Session
) -> None:
    req, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)

    # Approve recommendation -> reserves 10
    app_resp = client.post(
        f"/api/recommendations/{rec_id}/approve",
        json={"approved_by": "coord_1", "notes": "Approved full"},
    )
    assert app_resp.status_code == 200
    plan_id = app_resp.json()["id"]

    db_session.refresh(lot)
    db_session.refresh(req)
    assert lot.reserved_qty == 10
    assert lot.available_qty == 0
    assert req.status == "approved"
    assert req.items[0].quantity_allocated == 10

    # Repeated approval -> 409
    dup_app = client.post(f"/api/recommendations/{rec_id}/approve", json={})
    assert dup_app.status_code == 409

    # Create distribution -> scheduled
    dist_resp = client.post(
        "/api/distributions",
        json={"allocation_plan_id": plan_id, "carrier_label": "Van-1"},
    )
    assert dist_resp.status_code == 201
    dist_id = dist_resp.json()["id"]

    # Duplicate active distribution -> 409
    dup_dist = client.post(
        "/api/distributions",
        json={"allocation_plan_id": plan_id, "carrier_label": "Van-2"},
    )
    assert dup_dist.status_code == 409

    # Dispatch -> in_transit (must not reserve stock again)
    disp_resp = client.patch(
        f"/api/distributions/{dist_id}/status",
        json={"status": "in_transit"},
    )
    assert disp_resp.status_code == 200
    db_session.refresh(lot)
    assert lot.reserved_qty == 10

    # Deliver -> reserved -> distributed, request completed
    deliv_resp = client.patch(
        f"/api/distributions/{dist_id}/status",
        json={"status": "delivered"},
    )
    assert deliv_resp.status_code == 200
    db_session.refresh(lot)
    db_session.refresh(req)
    assert lot.reserved_qty == 0
    assert lot.distributed_qty == 10
    assert req.status == "completed"

    # Repeated delivery -> 409
    rep_deliv = client.patch(
        f"/api/distributions/{dist_id}/status",
        json={"status": "delivered"},
    )
    assert rep_deliv.status_code == 409


def test_human_modified_approval_and_partial_fulfillment(
    client: TestClient, db_session: Session
) -> None:
    req, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)

    # Human overrides to 4 units
    app_resp = client.post(
        f"/api/recommendations/{rec_id}/approve",
        json={
            "approved_by": "coord_1",
            "items_override": [
                {"lot_id": lot.id, "item_type": "blanket", "quantity": 4}
            ],
        },
    )
    assert app_resp.status_code == 200
    db_session.refresh(req)
    assert req.items[0].quantity_allocated == 4

    # Subsequent recommendation can still be generated for remaining 6
    rec2 = generate_recommendations(db_session, ai_enabled=False)
    assert rec2.generated_count == 1
    assert rec2.recommendations[0].proposed_items[0].outstanding_qty == 6


def test_reject_recommendation_has_zero_inventory_impact(
    client: TestClient, db_session: Session
) -> None:
    req, lot, rec_id = _seed_scenario(db_session)
    rej = client.post(
        f"/api/recommendations/{rec_id}/reject",
        json={"reviewed_by": "coord_1", "review_notes": "Wait for more stock"},
    )
    assert rej.status_code == 200
    assert rej.json()["status"] == "rejected"

    db_session.refresh(lot)
    db_session.refresh(req)
    assert lot.reserved_qty == 0
    assert req.status == "submitted"


def test_cancel_distribution_releases_stock_and_reopens_demand(
    client: TestClient, db_session: Session
) -> None:
    req, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)
    plan_id = client.post(f"/api/recommendations/{rec_id}/approve", json={}).json()["id"]
    dist_id = client.post(
        "/api/distributions",
        json={"allocation_plan_id": plan_id, "carrier_label": "Van-1"},
    ).json()["id"]

    cancel_resp = client.patch(
        f"/api/distributions/{dist_id}/status",
        json={"status": "cancelled", "handoff_notes": "Weather delay"},
    )
    assert cancel_resp.status_code == 200

    db_session.refresh(lot)
    db_session.refresh(req)
    assert lot.reserved_qty == 0
    assert lot.available_qty == 10
    assert req.items[0].quantity_allocated == 0
    assert req.status == "in_review"


def test_invalid_overrides_and_insufficient_stock(
    client: TestClient, db_session: Session
) -> None:
    _, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=5)

    # Exceeds available stock (5) -> 409
    over_stock = client.post(
        f"/api/recommendations/{rec_id}/approve",
        json={
            "items_override": [
                {"lot_id": lot.id, "item_type": "blanket", "quantity": 8}
            ]
        },
    )
    assert over_stock.status_code == 409

    # Unknown lot -> 422
    bad_lot = client.post(
        f"/api/recommendations/{rec_id}/approve",
        json={
            "items_override": [
                {"lot_id": "nonexistent-lot", "item_type": "blanket", "quantity": 2}
            ]
        },
    )
    assert bad_lot.status_code == 422


# Phase 10 isolated API test fixture.
import pytest
from fastapi.testclient import TestClient
from backend.app.db.session import get_db
from backend.app.main import app
from backend.app.core.config import settings


@pytest.fixture
def client(db_session, monkeypatch):
    monkeypatch.setattr(settings, "ai_enabled", False)

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.pop(get_db, None)



def test_partial_delivery_then_second_allocation_and_completion(
    client: TestClient, db_session: Session
) -> None:
    req, lot, rec1_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)

    # Approve 4 units
    plan1 = client.post(
        f"/api/recommendations/{rec1_id}/approve",
        json={
            "items_override": [
                {"lot_id": lot.id, "item_type": "blanket", "quantity": 4}
            ]
        },
    ).json()["id"]
    dist1 = client.post(
        "/api/distributions",
        json={"allocation_plan_id": plan1, "carrier_label": "Van-1"},
    ).json()["id"]
    client.patch(f"/api/distributions/{dist1}/status", json={"status": "in_transit"})
    client.patch(f"/api/distributions/{dist1}/status", json={"status": "delivered"})

    db_session.refresh(req)
    assert req.status != "completed"

    # Generate recommendation for remaining 6 units
    rec2_id = generate_recommendations(db_session, ai_enabled=False).recommendations[0].id
    plan2 = client.post(f"/api/recommendations/{rec2_id}/approve", json={}).json()["id"]
    dist2 = client.post(
        "/api/distributions",
        json={"allocation_plan_id": plan2, "carrier_label": "Van-2"},
    ).json()["id"]
    client.patch(f"/api/distributions/{dist2}/status", json={"status": "in_transit"})
    client.patch(f"/api/distributions/{dist2}/status", json={"status": "delivered"})

    db_session.refresh(req)
    db_session.refresh(lot)
    assert req.status == "completed"
    assert lot.distributed_qty == 10
    assert lot.reserved_qty == 0


def test_cancel_unscheduled_allocation_and_restore_donation_status(
    client: TestClient, db_session: Session
) -> None:
    from backend.app.models.donation import Donation

    req, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)
    plan_id = client.post(f"/api/recommendations/{rec_id}/approve", json={}).json()["id"]

    don = db_session.get(Donation, lot.donation_id)
    assert don is not None and don.status == "allocated"

    cancel_resp = client.post(
        f"/api/allocations/{plan_id}/cancel",
        json={"reason": "Coordinator cancelled"},
    )
    assert cancel_resp.status_code == 200
    assert cancel_resp.json()["status"] == "cancelled"

    db_session.refresh(don)
    db_session.refresh(lot)
    assert don.status == "verified"
    assert lot.reserved_qty == 0

    # Repeated cancellation -> 409
    rep = client.post(f"/api/allocations/{plan_id}/cancel", json={})
    assert rep.status_code == 409


def test_approval_and_delivery_rollback_on_audit_failure(
    client: TestClient, db_session: Session, monkeypatch
) -> None:
    from backend.app.services import allocation_service
    import pytest

    req, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)

    def _boom(*args, **kwargs):
        raise RuntimeError("Injected audit failure")

    monkeypatch.setattr(allocation_service, "record_audit_event", _boom)
    with pytest.raises(RuntimeError):
        client.post(f"/api/recommendations/{rec_id}/approve", json={})

    db_session.refresh(lot)
    assert lot.reserved_qty == 0


def test_delivery_rollback_on_audit_failure(
    client: TestClient, db_session: Session, monkeypatch
) -> None:
    from backend.app.models.allocation import AllocationPlan, DistributionRecord
    from backend.app.models.inventory import InventoryMovement
    from backend.app.services import allocation_service
    from sqlalchemy import func, select
    import pytest

    req, lot, rec_id = _seed_scenario(db_session, requested_qty=10, verified_qty=10)
    plan_id = client.post(f"/api/recommendations/{rec_id}/approve", json={}).json()["id"]
    dist_id = client.post(
        "/api/distributions",
        json={"allocation_plan_id": plan_id, "carrier_label": "Van-1"},
    ).json()["id"]
    client.patch(f"/api/distributions/{dist_id}/status", json={"status": "in_transit"})

    movements_before = db_session.scalar(select(func.count(InventoryMovement.id)))

    def _boom(*args, **kwargs):
        raise RuntimeError("Injected delivery audit failure")

    monkeypatch.setattr(allocation_service, "record_audit_event", _boom)
    with pytest.raises(RuntimeError):
        client.patch(f"/api/distributions/{dist_id}/status", json={"status": "delivered"})

    db_session.refresh(lot)
    db_session.refresh(req)
    plan = db_session.get(AllocationPlan, plan_id)
    dist = db_session.get(DistributionRecord, dist_id)
    movements_after = db_session.scalar(select(func.count(InventoryMovement.id)))

    assert lot.reserved_qty == 10
    assert lot.distributed_qty == 0
    assert plan is not None and plan.status == "in_progress"
    assert dist is not None and dist.status == "in_transit"
    assert req.status == "dispatched"
    assert movements_after == movements_before


def test_concurrent_approval_rejection_distribution_and_regeneration(
    tmp_path,
) -> None:
    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker
    from backend.app.core.errors import ConflictError
    from backend.app.db.base import Base
    from backend.app.schemas.allocation import (
        DistributionCreateRequest,
        RecommendationApproveRequest,
        RecommendationRejectRequest,
    )
    from backend.app.services.allocation_service import (
        approve_recommendation,
        cancel_allocation,
        create_distribution,
        reject_recommendation,
    )
    import pytest

    engine = create_engine(
        f"sqlite:///{(tmp_path / 'conc.db').as_posix()}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    with SessionLocal() as s_seed:
        _, _, rec_id = _seed_scenario(s_seed, requested_qty=10, verified_qty=10)

    # 1. Concurrent double approval
    with SessionLocal() as s1, SessionLocal() as s2:
        plan = approve_recommendation(s1, rec_id, RecommendationApproveRequest())
        with pytest.raises(ConflictError):
            approve_recommendation(s2, rec_id, RecommendationApproveRequest())

    # 2. Concurrent approval vs rejection
    with SessionLocal() as s_seed2:
        _, _, rec2_id = _seed_scenario(s_seed2, requested_qty=5, verified_qty=5)
    with SessionLocal() as s1, SessionLocal() as s2:
        approve_recommendation(s1, rec2_id, RecommendationApproveRequest())
        with pytest.raises(ConflictError):
            reject_recommendation(s2, rec2_id, RecommendationRejectRequest())

    # 3. Distribution creation vs allocation cancellation
    with SessionLocal() as s1, SessionLocal() as s2:
        cancel_allocation(s1, plan.id, reason="Cancelled")
        with pytest.raises(ConflictError):
            create_distribution(
                s2, DistributionCreateRequest(allocation_plan_id=plan.id, carrier_label="Van-1")
            )

    # 4. Recommendation regeneration vs approval
    with SessionLocal() as s_seed3:
        _, _, rec3_id = _seed_scenario(s_seed3, requested_qty=4, verified_qty=4)
    with SessionLocal() as s1, SessionLocal() as s2:
        generate_recommendations(s1, ai_enabled=False, regenerate=True)
        with pytest.raises(ConflictError):
            approve_recommendation(s2, rec3_id, RecommendationApproveRequest())
