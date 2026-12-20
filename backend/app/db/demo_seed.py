"""Synthetic data for the public read-only demo.

Every record is created through the existing validated service layer, so inventory
accounting (verified = available + reserved + distributed) and audit events follow the
same rules as the real workflow. Recommendations are generated with AI disabled, so their
source is the honest value "ai_disabled"; no AI output or execution metadata is fabricated.
"""

import logging

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.models.donation import Donation
from backend.app.models.relief import ReliefRequest
from backend.app.schemas.allocation import (
    DistributionCreateRequest,
    DistributionStatusUpdateRequest,
    RecommendationApproveRequest,
)
from backend.app.schemas.donation import CreateDonationPayload, DonationStatusUpdatePayload
from backend.app.schemas.relief import CreateReliefRequestPayload
from backend.app.services.allocation_service import (
    approve_recommendation,
    create_distribution,
    update_distribution_status,
)
from backend.app.services.donation_service import create_donation, update_donation_status
from backend.app.services.recommendation_service import generate_recommendations
from backend.app.services.relief_service import create_relief_request

logger = logging.getLogger(__name__)

SEED_NOTE = "Synthetic public-demo record."


def _request(db: Session, name: str, rtype: str, locality: str, people: int,
             item: str, qty: int, urgency: str) -> ReliefRequest:
    return create_relief_request(db, CreateReliefRequestPayload(
        requester_name=name, requester_type=rtype, city="Coimbatore", locality=locality,
        people_count=people, items=[{"item_type": item, "quantity": qty}], urgency=urgency,
        notes=SEED_NOTE,
    ))


def _donation(db: Session, name: str, dtype: str, locality: str, item: str, qty: int) -> Donation:
    return create_donation(db, CreateDonationPayload(
        donor_name=name, donor_type=dtype, city="Coimbatore", locality=locality,
        items=[{"item_type": item, "quantity": qty}], condition="new",
        availability="available_now", handover_preference="drop_off", notes=SEED_NOTE,
    ))


def _receive(db: Session, donation: Donation) -> None:
    update_donation_status(db, donation.id, DonationStatusUpdatePayload(status="received"))


def _verify(db: Session, donation: Donation, item: str, qty: int) -> None:
    update_donation_status(db, donation.id, DonationStatusUpdatePayload(
        status="verified", verified_items=[{"item_type": item, "quantity_verified": qty}],
    ))


def seed_public_demo_data(db: Session) -> bool:
    """Seed the demo dataset once. Returns False (and changes nothing) if data already exists."""
    existing = (db.scalar(select(func.count()).select_from(ReliefRequest)) or 0) + (
        db.scalar(select(func.count()).select_from(Donation)) or 0
    )
    if existing:
        logger.info("Public demo seed skipped: database already contains records.")
        return False

    # 1. The recorded walkthrough: 20 requested, 50 pledged, 40 verified, approved, delivered.
    shelter = _request(db, "Demo Community Warming Shelter", "shelter", "North Zone", 20,
                       "blanket", 20, "high")
    group = _donation(db, "Demo Winter Essentials Group", "community_group", "North Zone",
                      "blanket", 50)
    _receive(db, group)
    _verify(db, group, "blanket", 40)
    batch = generate_recommendations(db, request_ids=[shelter.id], ai_enabled=False)
    plan = approve_recommendation(db, batch.recommendations[0].id, RecommendationApproveRequest(
        approved_by="demo_coordinator", notes="Synthetic demo approval.",
    ))
    dist = create_distribution(db, DistributionCreateRequest(
        allocation_plan_id=plan.id, carrier_label="Demo volunteer van",
        handoff_notes="Synthetic delivery.",
    ))
    update_distribution_status(db, dist.id, DistributionStatusUpdateRequest(status="in_transit"))
    update_distribution_status(db, dist.id, DistributionStatusUpdateRequest(
        status="delivered", handoff_notes="Synthetic delivery completed.",
    ))

    # 2. A recommendation awaiting human review (deterministic, AI disabled).
    family = _request(db, "Demo Family Household", "family", "South Zone", 4,
                      "winter_coat", 4, "medium")
    coats = _donation(db, "Demo Neighbourhood Collective", "community_group", "South Zone",
                      "winter_coat", 12)
    _receive(db, coats)
    _verify(db, coats, "winter_coat", 12)
    generate_recommendations(db, request_ids=[family.id], ai_enabled=False)

    # 3. Open demand with no verified stock (shows shortages), plus stock not yet verified.
    _request(db, "Demo Outreach Hub", "community_organization", "East Zone", 12,
             "winter_kit", 10, "critical")
    _donation(db, "Demo Pledge Circle", "organization", "West Zone", "thermal_wear", 30)
    campus = _donation(db, "Demo Campus Drive", "organization", "North Zone", "blanket", 15)
    _receive(db, campus)

    logger.info("Public demo synthetic data seeded.")
    return True
