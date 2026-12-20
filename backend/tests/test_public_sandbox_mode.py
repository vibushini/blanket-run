"""Interactive public sandbox (PUBLIC_SANDBOX_MODE=true): isolation, workflow, limits, safety."""

from __future__ import annotations

import os
import time
from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from pydantic import ValidationError

from backend.app.core.config import Settings, settings
from backend.app.main import create_app

BASE = "https://testserver"
SAME_ORIGIN = {"Origin": BASE}

REQUEST_PAYLOAD = {
    "requester_name": "Fictional Test Shelter",
    "requester_type": "shelter",
    "city": "Demo City",
    "locality": "Test Zone",
    "people_count": 8,
    "items": [{"item_type": "thermal_wear", "quantity": 6}],
    "urgency": "high",
    "notes": "",
}
DONATION_PAYLOAD = {
    "donor_name": "Fictional Test Donor",
    "donor_type": "community_group",
    "city": "Demo City",
    "locality": "Test Zone",
    "items": [{"item_type": "thermal_wear", "quantity": 10}],
    "condition": "new",
    "availability": "available_now",
    "handover_preference": "drop_off",
    "notes": "",
}


@pytest.fixture()
def sandbox_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    sandbox_dir = tmp_path / "sandboxes"
    monkeypatch.setattr(settings, "public_sandbox_mode", True)
    monkeypatch.setattr(settings, "public_demo_mode", False)
    monkeypatch.setattr(settings, "ai_enabled", False)
    monkeypatch.setattr(settings, "demo_seed_on_startup", False)
    monkeypatch.setattr(settings, "sandbox_dir", str(sandbox_dir))
    monkeypatch.setattr(settings, "frontend_dist_dir", None)
    # A shared database that must never be touched in sandbox mode.
    monkeypatch.setattr(settings, "database_url", f"sqlite:///{(tmp_path / 'shared.db').as_posix()}")
    return sandbox_dir


@pytest.fixture()
def sandbox_app(sandbox_env: Path) -> Generator[FastAPI, None, None]:
    app = create_app()
    with TestClient(app, base_url=BASE):  # runs the lifespan once (builds the template)
        yield app


def _client(app: FastAPI) -> TestClient:
    return TestClient(app, base_url=BASE)


def _start(client: TestClient) -> str:
    resp = client.get("/api/sandbox/session")
    assert resp.status_code == 200, resp.text
    token = client.cookies.get("br_sandbox")
    assert token
    return token


def _lots_balanced(client: TestClient) -> list[dict]:
    lots = client.get("/api/inventory/lots").json()
    for lot in lots:
        assert lot["verified_qty"] == lot["available_qty"] + lot["reserved_qty"] + lot["distributed_qty"]
    return lots


# ---------------------------------------------------------------- configuration and modes
@pytest.mark.parametrize(
    "kwargs",
    [
        {"public_sandbox_mode": True, "public_demo_mode": True},
        {"public_sandbox_mode": True, "ai_enabled": True},
        {"public_sandbox_mode": True, "demo_seed_on_startup": True},
        {"public_sandbox_mode": True, "sandbox_dir": "relative/dir"},
        {"public_demo_mode": True, "ai_enabled": True},
    ],
)
def test_conflicting_configuration_is_rejected(kwargs: dict) -> None:
    with pytest.raises(ValidationError):
        Settings(**kwargs)


def test_valid_mode_configurations_load() -> None:
    assert Settings().public_sandbox_mode is False  # default local mode
    assert Settings(public_demo_mode=True).public_demo_mode is True
    assert Settings(public_sandbox_mode=True).public_sandbox_mode is True


def test_local_mode_has_no_sandbox_layer(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    from backend.app.db.session import create_db_engine, get_db, get_session_factory, init_db

    engine = create_db_engine(f"sqlite:///{(tmp_path / 'local.db').as_posix()}")
    init_db(engine_override=engine)
    factory = get_session_factory(engine_override=engine)

    def override() -> Generator:
        with factory() as db:
            yield db

    app = create_app()  # default settings: local mode
    app.dependency_overrides[get_db] = override
    with TestClient(app) as client:
        assert client.get("/api/sandbox/session").status_code == 404
        resp = client.post("/api/requests", json=REQUEST_PAYLOAD)  # no Origin needed locally
        assert resp.status_code == 201
        assert "set-cookie" not in resp.headers
    engine.dispose()


def test_read_only_mode_unchanged(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "public_demo_mode", True)
    app = create_app()
    with TestClient(app) as client:
        resp = client.post("/api/requests", json=REQUEST_PAYLOAD)
        assert resp.status_code == 403
        assert resp.json()["detail"]["code"] == "PUBLIC_DEMO_READ_ONLY"
        assert client.post("/api/sandbox/reset").status_code == 403


def test_shared_get_db_refuses_in_sandbox_mode(sandbox_env: Path) -> None:
    from backend.app.db.session import get_db

    with pytest.raises(RuntimeError):
        next(get_db())


# ---------------------------------------------------------------- sessions
def test_session_creation_cookie_and_storage(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    with _client(sandbox_app) as client:
        resp = client.get("/api/sandbox/session")
        assert resp.status_code == 200
        body = resp.json()
        assert body["mode"] == "interactive_sandbox"
        assert body["ai_enabled"] is False and body["recommendation_source"] == "ai_disabled"
        cookie = resp.headers["set-cookie"]
        for attr in ("HttpOnly", "SameSite=Strict", "Secure", "Path=/api"):
            assert attr in cookie
        token = client.cookies.get("br_sandbox")
        assert token and len(token) == 43
        files = os.listdir(sandbox_env)
        assert not any(token in name for name in files)  # token never used as a path
        assert len([f for f in files if not f.startswith("_template")]) == 1
        # The same cookie keeps the same sandbox (no new Set-Cookie).
        again = client.get("/api/requests")
        assert again.status_code == 200 and "set-cookie" not in again.headers
    assert not (sandbox_env.parent / "shared.db").exists()


def test_health_static_and_unknown_paths_do_not_create_sessions(
    sandbox_env: Path, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    dist = tmp_path / "dist"
    (dist / "assets").mkdir(parents=True)
    (dist / "index.html").write_text("<div id='root'></div>")
    (dist / "assets" / "app.js").write_text("console.log(1)")
    monkeypatch.setattr(settings, "frontend_dist_dir", str(dist))
    app = create_app()
    with _client(app) as client:
        for path in ("/api/health", "/", "/coordinator/donations", "/assets/app.js", "/api/nope"):
            resp = client.get(path)
            assert "set-cookie" not in resp.headers, path
        assert client.get("/api/health").json()["status"] == "ok"
        assert client.get("/api/nope").status_code == 404
        assert app.state.sandbox_manager.active_count == 0


def test_invalid_session_identifiers(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    bad_values = ["../../etc/passwd", "x", "A" * 43, "%2e%2e%2f" * 5, "a b"]
    for bad in bad_values:
        with _client(sandbox_app) as client:
            client.cookies.set("br_sandbox", bad, domain="testserver", path="/api")
            write = client.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
            assert write.status_code == 401
            assert write.json()["detail"]["code"] == "SANDBOX_SESSION_EXPIRED"
    names = os.listdir(sandbox_env)
    assert names == ["_template.sqlite3"]
    assert not (sandbox_env.parent / "etc").exists()


def test_startup_cleanup_only_removes_own_files(sandbox_env: Path) -> None:
    sandbox_env.mkdir(parents=True)
    keep = sandbox_env / "notes.txt"
    keep.write_text("not a sandbox file")
    stale = sandbox_env / f"{'a' * 64}.sqlite3"
    stale.write_bytes(b"old")
    app = create_app()
    with _client(app):
        assert keep.read_text() == "not a sandbox file"
        assert not stale.exists()


# ---------------------------------------------------------------- isolation
def test_two_sessions_are_isolated(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as a, _client(sandbox_app) as b:
        token_a, token_b = _start(a), _start(b)
        assert token_a != token_b

        created = a.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        assert created.status_code == 201
        req_id = created.json()["id"]
        assert len(a.get("/api/requests").json()) == 4
        assert len(b.get("/api/requests").json()) == 3

        # B can neither read nor change nor approve A's records.
        assert b.get(f"/api/requests/{req_id}").status_code == 404
        cancel = b.patch(
            f"/api/requests/{req_id}/status", json={"status": "cancelled"}, headers=SAME_ORIGIN
        )
        assert cancel.status_code == 404
        a_recs = a.post("/api/recommendations/generate", json={}, headers=SAME_ORIGIN).json()
        a_rec_ids = {r["id"] for r in a_recs["recommendations"]}
        b_rec_ids = {r["id"] for r in b.get("/api/recommendations").json()}
        for rec_id in a_rec_ids - b_rec_ids:
            assert (
                b.post(f"/api/recommendations/{rec_id}/approve", json={}, headers=SAME_ORIGIN).status_code
                == 404
            )
        assert a.get(f"/api/requests/{req_id}").json()["status"] != "cancelled"


def test_reset_affects_only_current_session(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as a, _client(sandbox_app) as b:
        _start(a), _start(b)
        a.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        b.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        b.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN)

        resp = a.post("/api/sandbox/reset", headers=SAME_ORIGIN)
        assert resp.status_code == 200 and resp.json() == {"status": "reset"}
        assert len(a.get("/api/requests").json()) == 3
        assert len(a.get("/api/donations").json()) == 4
        assert len(b.get("/api/requests").json()) == 4
        assert len(b.get("/api/donations").json()) == 5
        assert a.post("/api/sandbox/reset").status_code == 403  # reset needs same origin too


# ---------------------------------------------------------------- workflow + integrity
def test_complete_request_to_delivery_workflow(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        req = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        assert req.status_code == 201
        req_id = req.json()["id"]
        don = c.post("/api/donations", json=DONATION_PAYLOAD, headers=SAME_ORIGIN)
        assert don.status_code == 201
        don_id = don.json()["id"]

        def thermal() -> dict | None:
            return next((l for l in _lots_balanced(c) if l["item_type"] == "thermal_wear"), None)

        assert thermal() is None  # pledged is not physical inventory
        assert c.patch(f"/api/donations/{don_id}/status", json={"status": "received"}, headers=SAME_ORIGIN).status_code == 200
        assert thermal() is None  # received but unverified is not available stock
        verify = c.patch(
            f"/api/donations/{don_id}/status",
            json={"status": "verified", "verified_items": [{"item_type": "thermal_wear", "quantity_verified": 9}]},
            headers=SAME_ORIGIN,
        )
        assert verify.status_code == 200
        lot = thermal()
        assert lot and (lot["verified_qty"], lot["available_qty"], lot["reserved_qty"]) == (9, 9, 0)

        gen = c.post("/api/recommendations/generate", json={"request_ids": [req_id]}, headers=SAME_ORIGIN)
        assert gen.status_code == 200
        rec = next(r for r in gen.json()["recommendations"] if r["request_id"] == req_id)
        assert rec["source"] == "ai_disabled"
        assert rec["model_name"] is None
        assert rec["tools_invoked"] == []
        assert thermal()["reserved_qty"] == 0  # generation reserves nothing

        approve = c.post(f"/api/recommendations/{rec['id']}/approve", json={}, headers=SAME_ORIGIN)
        assert approve.status_code == 200
        plan_id = approve.json()["id"]
        lot = thermal()
        assert (lot["available_qty"], lot["reserved_qty"]) == (3, 6)
        dup = c.post(f"/api/recommendations/{rec['id']}/approve", json={}, headers=SAME_ORIGIN)
        assert dup.status_code == 409
        assert thermal()["reserved_qty"] == 6

        dist = c.post(
            "/api/distributions",
            json={"allocation_plan_id": plan_id, "carrier_label": "Demo van"},
            headers=SAME_ORIGIN,
        )
        assert dist.status_code == 201
        dist_id = dist.json()["id"]
        for state in ("in_transit", "delivered"):
            r = c.patch(f"/api/distributions/{dist_id}/status", json={"status": state}, headers=SAME_ORIGIN)
            assert r.status_code == 200, r.text
        lot = thermal()
        assert (lot["verified_qty"], lot["available_qty"], lot["reserved_qty"], lot["distributed_qty"]) == (9, 3, 0, 6)
        assert c.get(f"/api/requests/{req_id}").json()["status"] == "completed"


def test_concurrent_duplicate_approvals_cannot_oversubscribe(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        pending = [r for r in c.get("/api/recommendations").json() if r["status"] == "pending_review"]
        assert pending
        rec_id = pending[0]["id"]
        with ThreadPoolExecutor(max_workers=4) as pool:
            codes = list(
                pool.map(
                    lambda _: c.post(
                        f"/api/recommendations/{rec_id}/approve", json={}, headers=SAME_ORIGIN
                    ).status_code,
                    range(4),
                )
            )
        assert sorted(codes) == [200, 409, 409, 409]
        coat = next(l for l in _lots_balanced(c) if l["item_type"] == "winter_coat")
        assert coat["reserved_qty"] == 4 and coat["available_qty"] == 8


# ---------------------------------------------------------------- expiry and limits
def test_session_expiry_and_cleanup(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    manager = sandbox_app.state.sandbox_manager
    with _client(sandbox_app) as c:
        old = _start(c)
        c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        real = time.monotonic
        manager._clock = lambda: real() + settings.sandbox_idle_ttl_seconds + 5
        expired_write = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        assert expired_write.status_code == 401
        assert expired_write.json()["detail"]["code"] == "SANDBOX_SESSION_EXPIRED"
        assert [f for f in os.listdir(sandbox_env) if not f.startswith("_template")] == []
        fresh = _start(c)
        assert fresh != old
        assert len(c.get("/api/requests").json()) == 3  # fresh sandbox, original state


def test_sweep_removes_idle_sessions_without_requests(sandbox_app: FastAPI, sandbox_env: Path) -> None:
    manager = sandbox_app.state.sandbox_manager
    with _client(sandbox_app) as a, _client(sandbox_app) as b:
        _start(a), _start(b)
        assert manager.active_count == 2
        real = time.monotonic
        manager._clock = lambda: real() + settings.sandbox_max_age_seconds + 5
        assert manager.sweep(force=True) == 2
        assert manager.active_count == 0
        assert os.listdir(sandbox_env) == ["_template.sqlite3"]


def test_session_capacity_limit(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_max_sessions", 2)
    app = create_app()
    with _client(app):
        with _client(app) as a, _client(app) as b, _client(app) as c:
            _start(a), _start(b)
            full = c.get("/api/sandbox/session")
            assert full.status_code == 503
            assert full.json()["detail"]["code"] == "SANDBOX_CAPACITY_REACHED"
            assert "br_sandbox" not in c.cookies
            # Once a sandbox has been idle long enough it is evicted to make room.
            manager = app.state.sandbox_manager
            real = time.monotonic
            manager._clock = lambda: real() + settings.sandbox_evict_idle_after_seconds + 5
            assert c.get("/api/sandbox/session").status_code == 200
            assert manager.active_count == 2


def test_record_limit_per_session(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_max_relief_requests", 4)  # seed already has 3
    app = create_app()
    with _client(app), _client(app) as c:
        _start(c)
        assert c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).status_code == 201
        over = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        assert over.status_code == 429
        assert over.json()["detail"]["code"] == "SANDBOX_RECORD_LIMIT"
        assert len(c.get("/api/requests").json()) == 4
        assert c.post("/api/sandbox/reset", headers=SAME_ORIGIN).status_code == 200
        assert c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).status_code == 201


def test_storage_limit_per_session(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_max_db_bytes", 1024)  # far below the template size
    app = create_app()
    with _client(app), _client(app) as c:
        _start(c)
        resp = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        assert resp.status_code == 507
        assert resp.json()["detail"]["code"] == "SANDBOX_STORAGE_LIMIT"
        assert c.get("/api/requests").status_code == 200  # reads still work


def test_write_rate_limit(sandbox_env: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "sandbox_writes_per_minute", 3)
    app = create_app()
    with _client(app), _client(app) as c:
        _start(c)
        codes = [
            c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN).status_code
            for _ in range(4)
        ]
        assert codes == [201, 201, 201, 429]
        last = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=SAME_ORIGIN)
        assert last.json()["detail"]["code"] == "SANDBOX_RATE_LIMITED"
        assert int(last.headers["Retry-After"]) >= 1
        assert c.get("/api/requests").status_code == 200  # reads unaffected


def test_per_ip_request_and_session_creation_limits(
    sandbox_env: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "sandbox_new_sessions_per_hour_per_ip", 2)
    monkeypatch.setattr(settings, "sandbox_requests_per_minute_per_ip", 10)
    app = create_app()
    with _client(app):
        with _client(app) as a, _client(app) as b, _client(app) as c:
            _start(a), _start(b)
            third = c.get("/api/sandbox/session")
            assert third.status_code == 429
            assert third.json()["detail"]["code"] == "SANDBOX_SESSION_RATE_LIMITED"
            codes = [a.get("/api/requests").status_code for _ in range(10)]
            assert codes[-1] == 429
            assert a.get("/api/health").status_code == 200  # health is never limited


def test_oversized_request_rejected(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        big = dict(REQUEST_PAYLOAD, notes="x" * (settings.sandbox_max_body_bytes + 10))
        resp = c.post("/api/requests", json=big, headers=SAME_ORIGIN)
        assert resp.status_code == 413
        assert resp.json()["detail"]["code"] == "SANDBOX_REQUEST_TOO_LARGE"
        bad_len = c.post(
            "/api/requests",
            content=b"{}",
            headers={**SAME_ORIGIN, "Content-Type": "application/json", "Content-Length": "abc"},
        )
        assert bad_len.status_code in (400, 413)
        assert len(c.get("/api/requests").json()) == 3


def test_cross_origin_mutations_blocked(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        for headers in (
            {"Origin": "https://evil.example"},
            {"Origin": "null"},
            {"Referer": "https://evil.example/page"},
            {},
        ):
            resp = c.post("/api/requests", json=REQUEST_PAYLOAD, headers=headers)
            assert resp.status_code == 403, headers
            assert resp.json()["detail"]["code"] == "SANDBOX_CROSS_ORIGIN_BLOCKED"
        assert len(c.get("/api/requests").json()) == 3
        ok = c.post("/api/requests", json=REQUEST_PAYLOAD, headers={"Referer": f"{BASE}/request-relief"})
        assert ok.status_code == 201  # same-origin Referer is accepted when Origin is absent


def test_public_ai_stays_disabled(sandbox_app: FastAPI) -> None:
    with _client(sandbox_app) as c:
        _start(c)
        gen = c.post("/api/recommendations/generate", json={"regenerate": True}, headers=SAME_ORIGIN)
        assert gen.status_code == 200
        recs = c.get("/api/recommendations").json()
        assert recs and {r["source"] for r in recs} == {"ai_disabled"}
        assert all(r["model_name"] is None and r["tools_invoked"] == [] for r in recs)
