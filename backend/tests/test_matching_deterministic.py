from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from backend.app.models.donation import Donation, DonationItem
from backend.app.models.inventory import InventoryLot
from backend.app.models.relief import ReliefRequest, ReliefRequestItem
import pytest

from backend.app.core.errors import NotFoundError
from backend.app.services.matching_service import (
    run_deterministic_matching,
    match_single_request,
)


def _add_request(
    db: Session,
    *,
    name: str = "Demo Hub",
    city: str = "Demo City",
    locality: str = "North",
    people_count: int = 10,
    urgency: str = "medium",
    status: str = "submitted",
    created_at: datetime | None = None,
    items: list[tuple[str, int, int]] | None = None,
) -> ReliefRequest:
    req = ReliefRequest(
        requester_name=name,
        requester_type="shelter",
        city=city,
        locality=locality,
        people_count=people_count,
        urgency=urgency,
        status=status,
        notes="",
        created_at=created_at or datetime(2026, 12, 18, 12, 0, 0, tzinfo=timezone.utc),
        items=[
            ReliefRequestItem(
                item_type=t, quantity_requested=req_q, quantity_allocated=alloc_q
            )
            for t, req_q, alloc_q in (items or [("blanket", 10, 0)])
        ],
    )
    db.add(req)
    db.flush()
    return req


def _add_lot(
    db: Session,
    *,
    item_type: str = "blanket",
    city: str = "Demo City",
    locality: str = "North",
    verified_qty: int = 10,
    reserved_qty: int = 0,
    distributed_qty: int = 0,
    created_at: datetime | None = None,
) -> InventoryLot:
    don = Donation(
        donor_name="Donor",
        donor_type="individual",
        city=city,
        locality=locality,
        condition="new",
        availability="available_now",
        handover_preference="drop_off",
        notes="",
        status="verified",
    )
    db.add(don)
    db.flush()
    d_item = DonationItem(
        donation_id=don.id,
        item_type=item_type,
        quantity_pledged=verified_qty,
        quantity_verified=verified_qty,
    )
    db.add(d_item)
    db.flush()
    lot = InventoryLot(
        donation_id=don.id,
        donation_item_id=d_item.id,
        item_type=item_type,
        condition="new",
        city=city,
        locality=locality,
        verified_qty=verified_qty,
        reserved_qty=reserved_qty,
        distributed_qty=distributed_qty,
        created_at=created_at or datetime(2026, 12, 18, 10, 0, 0, tzinfo=timezone.utc),
    )
    db.add(lot)
    db.flush()
    return lot


def test_empty_requests_and_inventory(db_session: Session) -> None:
    res = run_deterministic_matching(db_session)
    assert res.proposals == []
    assert res.is_proposal is True


def test_full_partial_and_unavailable_matches_and_no_db_mutation(
    db_session: Session,
) -> None:
    req = _add_request(
        db_session,
        items=[("blanket", 10, 0), ("winter_coat", 5, 0)],
    )
    lot = _add_lot(db_session, item_type="blanket", verified_qty=6)
    db_session.commit()

    res = run_deterministic_matching(db_session)
    assert len(res.proposals) == 1
    p = res.proposals[0]
    assert p.request_id == req.id
    assert p.match_status == "partial"

    by_type = {i.item_type: i for i in p.items}
    assert by_type["blanket"].proposed_qty == 6
    assert by_type["blanket"].shortage_qty == 4
    assert by_type["winter_coat"].proposed_qty == 0
    assert by_type["winter_coat"].shortage_qty == 5

    # Strictly read-only: no DB mutations
    db_session.refresh(lot)
    db_session.refresh(req)
    assert lot.reserved_qty == 0
    assert req.status == "submitted"


def test_urgency_prioritization_and_competing_requests_budget(
    db_session: Session,
) -> None:
    low_req = _add_request(
        db_session,
        name="Low",
        urgency="low",
        people_count=500,
        items=[("blanket", 10, 0)],
    )
    crit_req = _add_request(
        db_session,
        name="Critical",
        urgency="critical",
        people_count=1,
        items=[("blanket", 8, 0)],
    )
    _add_lot(db_session, item_type="blanket", verified_qty=10)
    db_session.commit()

    res = run_deterministic_matching(db_session)
    assert [p.request_id for p in res.proposals] == [crit_req.id, low_req.id]
    assert res.proposals[0].match_status == "full"
    assert res.proposals[0].items[0].proposed_qty == 8
    assert res.proposals[1].match_status == "partial"
    assert res.proposals[1].items[0].proposed_qty == 2
    assert res.proposals[1].items[0].shortage_qty == 8


def test_excludes_pledged_received_reserved_distributed_and_ineligible_requests(
    db_session: Session,
) -> None:
    # Pledged and received donations have no lots, and lot has reserved/distributed
    db_session.add(
        Donation(
            donor_name="Pledged",
            donor_type="individual",
            city="Demo City",
            locality="North",
            condition="new",
            availability="available_now",
            handover_preference="drop_off",
            notes="",
            status="pledged",
            items=[DonationItem(item_type="blanket", quantity_pledged=50)],
        )
    )
    _add_lot(
        db_session,
        item_type="blanket",
        verified_qty=10,
        reserved_qty=4,
        distributed_qty=4,
    )
    _add_request(db_session, status="cancelled", items=[("blanket", 5, 0)])
    eligible = _add_request(
        db_session, status="in_review", items=[("blanket", 10, 6)]
    )
    db_session.commit()

    res = run_deterministic_matching(db_session)
    assert len(res.proposals) == 1
    p = res.proposals[0]
    assert p.request_id == eligible.id
    assert p.items[0].outstanding_qty == 4
    assert p.items[0].proposed_qty == 2
    assert p.items[0].shortage_qty == 2


def test_location_preference_and_determinism(db_session: Session) -> None:
    fixed_now = datetime(2026, 12, 18, 15, 0, 0, tzinfo=timezone.utc)
    _add_request(
        db_session,
        city="Demo City",
        locality="North",
        items=[("blanket", 5, 0)],
    )
    nonlocal_lot = _add_lot(
        db_session,
        city="Other City",
        locality="South",
        verified_qty=5,
        created_at=fixed_now - timedelta(hours=5),
    )
    local_lot = _add_lot(
        db_session,
        city="Demo City",
        locality="North",
        verified_qty=5,
        created_at=fixed_now - timedelta(hours=1),
    )
    db_session.commit()

    r1 = run_deterministic_matching(db_session, now=fixed_now)
    r2 = run_deterministic_matching(db_session, now=fixed_now)
    assert r1.model_dump() == r2.model_dump()

    lot_props = r1.proposals[0].items[0].lot_proposals
    assert len(lot_props) == 1
    assert lot_props[0].lot_id == local_lot.id
    assert lot_props[0].location_scope == "same_locality"
    assert lot_props[0].lot_id != nonlocal_lot.id



def test_unavailable_match_and_received_stock_exclusion(db_session):
    req = _add_request(db_session)

    db_session.add(
        Donation(
            donor_name="Received Demo",
            donor_type="individual",
            city="Demo City",
            locality="North",
            condition="new",
            availability="available_now",
            handover_preference="drop_off",
            notes="",
            status="received",
            items=[
                DonationItem(
                    item_type="blanket",
                    quantity_pledged=50,
                )
            ],
        )
    )
    db_session.commit()

    result = run_deterministic_matching(db_session)
    proposal = result.proposals[0]

    assert proposal.request_id == req.id
    assert proposal.match_status == "unavailable"
    assert proposal.items[0].proposed_qty == 0
    assert proposal.items[0].shortage_qty == 10


def test_fully_allocated_request_excluded(db_session):
    req = _add_request(
        db_session,
        items=[("blanket", 10, 10)],
    )
    _add_lot(db_session)
    db_session.commit()

    assert run_deterministic_matching(db_session).proposals == []

    with pytest.raises(NotFoundError):
        match_single_request(db_session, req.id)


def test_priority_tie_breaker_and_single_request(db_session):
    fixed_now = datetime(
        2026, 12, 18, 15, 0, 0,
        tzinfo=timezone.utc,
    )

    first = _add_request(db_session)
    second = _add_request(db_session)
    _add_lot(db_session, verified_qty=15)
    db_session.commit()

    result = run_deterministic_matching(
        db_session,
        now=fixed_now,
    )

    expected_ids = sorted([first.id, second.id])

    assert [p.request_id for p in result.proposals] == expected_ids
    assert result.proposals[0].items[0].proposed_qty == 10
    assert result.proposals[1].items[0].proposed_qty == 5

    single = match_single_request(
        db_session,
        expected_ids[1],
        now=fixed_now,
    )

    assert single.model_dump() == result.proposals[1].model_dump()
