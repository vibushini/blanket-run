from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
import pytest

from backend.app.models.audit import AuditEvent
from backend.app.models.donation import Donation, DonationItem
from backend.app.models.relief import ReliefRequest, ReliefRequestItem
from backend.app.services.audit_service import record_audit_event


def test_phase9_tables_created(db_session: Session) -> None:
    inspector = inspect(db_session.get_bind())
    tables = set(inspector.get_table_names())
    assert tables == {
        "relief_requests",
        "relief_request_items",
        "donations",
        "donation_items",
        "audit_events",
        "inventory_lots",
        "inventory_movements",
        "ai_recommendations",
        "allocation_plans",
        "allocation_items",
        "distribution_records",
    }


def test_sqlite_foreign_keys_enabled(db_session: Session) -> None:
    fk_enabled = db_session.execute(text("PRAGMA foreign_keys;")).scalar_one()
    assert fk_enabled == 1


def test_relief_request_defaults_and_constraints(db_session: Session) -> None:
    req = ReliefRequest(
        requester_name="Demo Hub",
        requester_type="shelter",
        city="Demo City",
        locality="North District",
        people_count=10,
        urgency="high",
        notes="",
        items=[ReliefRequestItem(item_type="blanket", quantity_requested=5)],
    )
    db_session.add(req)
    db_session.commit()
    db_session.refresh(req)

    assert req.status == "submitted"
    assert req.items[0].quantity_allocated == 0

    req.items[0].quantity_allocated = 6
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_donation_defaults_and_duplicate_item_constraint(db_session: Session) -> None:
    donation = Donation(
        donor_name="Demo Donor",
        donor_type="individual",
        city="Demo City",
        locality="East District",
        condition="new",
        availability="available_now",
        handover_preference="drop_off",
        notes="",
        items=[
            DonationItem(item_type="blanket", quantity_pledged=4),
            DonationItem(item_type="blanket", quantity_pledged=2),
        ],
    )
    db_session.add(donation)
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_audit_event_participates_in_caller_transaction(db_session: Session) -> None:
    record_audit_event(
        db_session,
        action="created",
        entity_type="relief_request",
        entity_id="req-123",
        actor="public_form",
        details={"status": "submitted"},
    )
    db_session.rollback()
    assert db_session.query(AuditEvent).count() == 0

    record_audit_event(
        db_session,
        action="created",
        entity_type="relief_request",
        entity_id="req-123",
        actor="public_form",
        details={"status": "submitted"},
    )
    db_session.commit()
    assert db_session.query(AuditEvent).count() == 1
