"""Tests for the optional public read-only demo deployment (PUBLIC_DEMO_MODE)."""

from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.app.core.config import Settings, settings
from backend.app.core.demo_mode import PUBLIC_DEMO_READ_ONLY_CODE
from backend.app.db.demo_seed import seed_public_demo_data
from backend.app.db.session import get_db
from backend.app.main import create_app
from backend.app.models.donation import Donation
from backend.app.models.inventory import InventoryLot
from backend.app.models.recommendation import AiRecommendation
from backend.app.models.relief import ReliefRequest

# Every state-changing endpoint exposed by the API router.
MUTATION_ENDPOINTS = [
    ("POST", "/api/requests"),
    ("PATCH", "/api/requests/any-id/status"),
    ("POST", "/api/donations"),
    ("PATCH", "/api/donations/any-id/status"),
    ("POST", "/api/recommendations/generate"),
    ("POST", "/api/recommendations/any-id/approve"),
    ("POST", "/api/recommendations/any-id/reject"),
    ("POST", "/api/allocations/any-id/cancel"),
    ("POST", "/api/distributions"),
    ("PATCH", "/api/distributions/any-id/status"),
    ("PUT", "/api/requests"),
    ("DELETE", "/api/requests/any-id"),
]

VALID_REQUEST = {
    "requester_name": "Local Test Shelter",
    "requester_type": "shelter",
    "city": "Demo City",
    "locality": "North",
    "people_count": 5,
    "items": [{"item_type": "blanket", "quantity": 5}],
    "urgency": "high",
    "notes": "",
}


def _client_for(app: FastAPI, db_session: Session) -> TestClient:
    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


@pytest.fixture()
def demo_app(monkeypatch: pytest.MonkeyPatch) -> FastAPI:
    monkeypatch.setattr(settings, "public_demo_mode", True)
    monkeypatch.setattr(settings, "ai_enabled", False)
    return create_app()


@pytest.mark.parametrize(("method", "path"), MUTATION_ENDPOINTS)
def test_public_demo_blocks_every_mutation(
    demo_app: FastAPI, db_session: Session, method: str, path: str
) -> None:
    client = _client_for(demo_app, db_session)
    resp = client.request(method, path, json=VALID_REQUEST)
    assert resp.status_code == 403
    assert resp.json()["detail"]["code"] == PUBLIC_DEMO_READ_ONLY_CODE
    # Nothing was written.
    assert db_session.scalar(select(func.count()).select_from(ReliefRequest)) == 0


def test_public_demo_allows_reads(demo_app: FastAPI, db_session: Session) -> None:
    seed_public_demo_data(db_session)
    client = _client_for(demo_app, db_session)
    assert client.get("/api/health").json()["status"] == "ok"
    for path in ("/api/requests", "/api/donations", "/api/inventory", "/api/inventory/lots",
                 "/api/recommendations", "/api/allocations", "/api/distributions"):
        assert client.get(path).status_code == 200, path
    assert len(client.get("/api/requests").json()) == 3


def test_default_mode_keeps_local_writes(db_session: Session) -> None:
    assert settings.public_demo_mode is False
    client = _client_for(create_app(), db_session)
    resp = client.post("/api/requests", json=VALID_REQUEST)
    assert resp.status_code == 201
    assert db_session.scalar(select(func.count()).select_from(ReliefRequest)) == 1


def test_seed_is_consistent_honest_and_idempotent(db_session: Session) -> None:
    assert seed_public_demo_data(db_session) is True
    counts = (
        db_session.scalar(select(func.count()).select_from(ReliefRequest)),
        db_session.scalar(select(func.count()).select_from(Donation)),
    )
    assert seed_public_demo_data(db_session) is False
    assert counts == (
        db_session.scalar(select(func.count()).select_from(ReliefRequest)),
        db_session.scalar(select(func.count()).select_from(Donation)),
    ) == (3, 4)

    for lot in db_session.scalars(select(InventoryLot)):
        assert lot.verified_qty == lot.available_qty + lot.reserved_qty + lot.distributed_qty
    blanket = db_session.scalar(select(InventoryLot).where(InventoryLot.item_type == "blanket"))
    assert (blanket.verified_qty, blanket.available_qty, blanket.reserved_qty,
            blanket.distributed_qty) == (40, 20, 0, 20)

    shelter = db_session.scalar(
        select(ReliefRequest).where(ReliefRequest.requester_name == "Demo Community Warming Shelter")
    )
    assert shelter.status == "completed"
    # No fabricated AI output: every seeded recommendation is honestly deterministic.
    sources = {r.source for r in db_session.scalars(select(AiRecommendation))}
    assert sources == {"ai_disabled"}


def test_public_demo_requires_ai_disabled() -> None:
    with pytest.raises(ValidationError):
        Settings(public_demo_mode=True, ai_enabled=True)


def test_spa_serving_and_deep_link_refresh(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, db_session: Session
) -> None:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<!doctype html><div id=root>SPA</div>", encoding="utf-8")
    (dist / "assets" / "app.js").write_text("console.log('ok')", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("outside dist", encoding="utf-8")
    monkeypatch.setattr(settings, "frontend_dist_dir", str(dist))
    client = _client_for(create_app(), db_session)

    assert "SPA" in client.get("/").text
    for deep_link in ("/coordinator/donations", "/coordinator/ai-recommendations", "/donate"):
        resp = client.get(deep_link)
        assert resp.status_code == 200 and "SPA" in resp.text, deep_link
    assert client.get("/assets/app.js").text == "console.log('ok')"
    assert "outside dist" not in client.get("/../secret.txt").text
    assert "outside dist" not in client.get("/assets/%2e%2e/%2e%2e/secret.txt").text
    missing_api = client.get("/api/does-not-exist")
    assert missing_api.status_code == 404
    assert "SPA" not in missing_api.text
    assert client.get("/api/health").json()["status"] == "ok"
