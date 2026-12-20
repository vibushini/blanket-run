# Blanket Run — MVP Scope & Development Plan

> **Phase:** Phase 1 — Frontend Contract Analysis & Backend Planning  
> **Branch:** `feature/backend-ai`  
> **Frontend Reference Commit:** `35b86b1e705f8d8729fe03c6fafe6299a959b4f2`  
> **Status:** Planning Document (No runtime implementation in Phase 1)

---

## 1. Project Objectives

Deliver a reliable, end-to-end, local-first backend and agentic AI workflow for **Blanket Run** (Team `KV_sparkz`, AWS Winter Hacks) that:
1. Preserves 100% compatibility with the existing React + TypeScript frontend contracts (`POST/GET /api/requests`, `POST/GET /api/donations`).
2. Enforces strict physical inventory integrity and human-in-the-loop approval via SQLite + FastAPI.
3. Integrates **AWS Strands Agents SDK (`1.70.0`)** with local **Ollama (`qwen2.5:3b`)** in a genuinely functional tool-using allocation advisor role, backed by a deterministic fallback when Ollama is unavailable.
4. Runs locally with zero AWS cloud expenditure while remaining clean, well-tested, and demo-ready.

---

## 2. Prioritized Feature Scope (P0 / P1 / P2)

### P0 — Essential Hackathon MVP
- FastAPI application skeleton, configuration, CORS for Vite (`localhost:5173`), and `GET /api/health`.
- SQLite + SQLAlchemy schema & atomic transaction helpers.
- `POST /api/requests`, `GET /api/requests`, `GET /api/requests/{id}`, `PATCH /api/requests/{id}/status`.
- `POST /api/donations`, `GET /api/donations`, `GET /api/donations/{id}`, `PATCH /api/donations/{id}/status` (`pledged -> received -> verified -> allocated`).
- `GET /api/inventory` showing verified, reserved, available, distributed, and pledged counts.
- Deterministic prioritization, shortage calculation, and candidate allocation engine.
- AWS Strands `AllocationAdvisorAgent` with bounded read-only/compute tools + `OllamaModel` (`qwen2.5:3b`) + deterministic fallback.
- Recommendation endpoints (`POST /api/recommendations/generate`, `GET /api/recommendations`, `POST /api/recommendations/{id}/approve`, `POST /api/recommendations/{id}/reject`).
- Distribution endpoints (`POST /api/distributions`, `GET /api/distributions`, `PATCH /api/distributions/{id}/status`).
- Frontend HTTP service swap (`reliefService.ts`, `donationService.ts`) + coordinator dashboard API wiring + synthetic demo seed script.

### P1 — Important Enhancements (If Time Permits)
- `GET /api/overview/summary` KPI aggregation endpoint for `CoordinatorOverviewPage`.
- `GET /api/audit-events` endpoint and coordinator audit log table.
- `GET /api/inventory/lots` for granular condition/city lot visibility.
- Request filtering (`?status=&urgency=&city=`) and donation filtering (`?status=&condition=&city=`).
- Optional `ai_assessment` population on `ReliefRequest` when AI triage runs.

### P2 — Optional Future Improvements (Do Not Delay MVP)
- Coordinator authentication / role-based access control.
- Multi-hub geographic distance scoring or route optimization.
- Alembic database migrations (simple `Base.metadata.create_all` / schema versioning suffices for hackathon SQLite).
- Cloud deployment / Amazon Bedrock adapter (only if hackathon eligibility requires cloud hosting and credentials/budget are confirmed).

---

## 3. Phase-by-Phase Implementation Roadmap

> **Note:** Phase 0 and Phase 1 are complete/current. Phases 2–14 define the upcoming execution plan.

### Phase 0: Environment & GitHub Setup — COMPLETED
- **Deliverables:** Python `3.11.9` `.venv`, `strands-agents 1.70.0`, Ollama + `qwen2.5:3b`, GitHub repo & branches (`feature/backend-ai` tracking `origin/feature/backend-ai`).

### Phase 1: Frontend Contract Analysis & Architecture Planning — CURRENT
- **Deliverables:** `backend/docs/{API_CONTRACT,ARCHITECTURE,BUSINESS_RULES,DEVELOPMENT_PLAN}.md` (including copyable frontend handoff in `API_CONTRACT.md`).
- **Git Checkpoint:** `docs(backend): complete phase 1 contract and architecture planning`.

### Phase 2: FastAPI Scaffolding & Health Endpoint
- **Objective:** Establish `backend/app/` package structure, settings, CORS, error handlers, and `GET /api/health`.
- **Dependencies:** Phase 1 approval.
- **Modules:** `app/main.py`, `app/core/{config,errors,logging}.py`, `app/api/{router,health}.py`, `requirements.txt`, `.env.example`, `backend/README.md`, `tests/test_health.py`.
- **Acceptance Criteria:** `uvicorn app.main:app` boots cleanly; `GET /api/health` returns `200 OK`; `pytest` passes.
- **Verification:** Run `pytest tests/test_health.py` and `TestClient` health check.
- **Risks:** Missing FastAPI/SQLAlchemy/Pydantic packages in `.venv` (verify/install in Phase 2).
- **Git Checkpoint:** `feat(backend): scaffold fastapi app and health endpoint`.

### Phase 3: Core Database Foundation, Pydantic Schemas & Early Coordinator Contract Alignment
- **Objective:** Implement SQLite engine/session pragmas, **core intake & audit SQLAlchemy models only** (`relief_requests`, `relief_request_items`, `donations`, `donation_items`, `audit_events`), Pydantic v2 contract schemas (omitting absent `ai_assessment`, enforcing UUID v4, UTC ISO 8601, and proposed limits `120`/`80`/`500`/`1..10000`/`1..100000`), and **finalize coordinator API contracts early with Vibushini** so coordinator UI pages can be developed in parallel.
- **Dependencies:** Phase 2.
- **Modules:** `app/db/{base,session}.py`, `app/models/{relief,donation,audit}.py`, `app/schemas/*.py`, `tests/conftest.py`, `tests/test_schemas.py`.
- **Acceptance Criteria:** Core tables create cleanly in ephemeral SQLite; foreign keys and CHECK constraints enforced; Pydantic schemas reject invalid enums, duplicate items, booleans-as-ints, and unknown fields while matching frontend TS types; coordinator API shapes (`/api/inventory`, `/api/recommendations/generate`, `/api/recommendations`, `/approve|reject`, `/api/allocations`, `/api/distributions`) and Vite `/api` proxy decision confirmed with Vibushini.
- **Verification:** Pytest schema & DB constraint unit tests + teammate sign-off on `API_CONTRACT.md` handoff.
- **Risks:** SQLite `CHECK` syntax differences or delayed frontend contract confirmation blocking parallel coordinator UI work.
- **Git Checkpoint:** `feat(backend): add core sqlite models and pydantic contract schemas`.

### Phase 4: Relief Request APIs
- **Objective:** Implement `POST /api/requests`, `GET /api/requests`, `GET /api/requests/{id}`, and `PATCH /api/requests/{id}/status`.
- **Dependencies:** Phase 3.
- **Modules:** `app/services/relief_service.py`, `app/services/audit_service.py`, `app/api/requests.py`, `tests/test_requests_api.py`.
- **Acceptance Criteria:** Exact payload/response parity with `frontend/src/types/relief.ts` (with absent `ai_assessment` omitted, never `null`); newest-first ordering; `notes` always string; invalid transitions return `409`.
- **Verification:** Pytest API integration tests covering happy paths, `422` validation edge cases, and `404`/`409`.
- **Risks:** Client/server validation limit mismatch if UI bounds are not mirrored.
- **Git Checkpoint:** `feat(backend): implement relief request endpoints and lifecycle`.

### Phase 5: Donation & Verified Inventory APIs
- **Objective:** Add `inventory_lots` and `inventory_movements` SQLite models incrementally; implement `POST /api/donations`, `GET /api/donations`, status verification workflow, `InventoryLot` creation, and `GET /api/inventory`.
- **Dependencies:** Phase 4.
- **Modules:** `app/models/inventory.py`, `app/services/{donation_service,inventory_service}.py`, `app/api/{donations,inventory}.py`, `tests/test_donations_api.py`, `tests/test_inventory_rules.py`.
- **Acceptance Criteria:** `pledged` and `received` donations never appear in `available_qty`; `verified` creates lots and ledger entries; partial/invalid transitions blocked with `409`.
- **Verification:** Pytest tests proving pledged stock is excluded from inventory until verified.
- **Risks:** Verified count differing from pledged count (handled via `quantity_verified`).
- **Git Checkpoint:** `feat(backend): implement donation intake and verified inventory ledger`.

### Phase 6: Deterministic Resource Matching & Prioritization
- **Objective:** Build pure-Python prioritization scoring, shortage calculation, candidate lot matching, and plan validation.
- **Dependencies:** Phase 5.
- **Modules:** `app/services/matching_service.py`, `app/agents/fallback.py`, `tests/test_matching_deterministic.py`.
- **Acceptance Criteria:** Deterministic engine produces reproducible priority scores, respects `available_qty`, handles partial shortages, and blocks invalid plans.
- **Verification:** Unit tests across full stock, partial stock, zero stock, and multi-request contention.
- **Risks:** Tie-breaking ambiguity (document deterministic tie-breaker: urgency weight -> people_count -> `created_at ASC`).
- **Git Checkpoint:** `feat(backend): add deterministic matching and constraint validator`.

### Phase 7: AWS Strands Agent Implementation
- **Objective:** Implement `@tool` functions (`app/tools/relief_tools.py`) and `AllocationAdvisorAgent` (`app/agents/allocation_agent.py`) with unit tests using a mocked Strands model.
- **Dependencies:** Phase 6.
- **Modules:** `app/tools/relief_tools.py`, `app/agents/{allocation_agent,orchestrator}.py`, `tests/test_agent_fallback.py`.
- **Acceptance Criteria:** Tools are strictly read-only/computational; prompt injection in `notes` cannot mutate DB; malformed/offline agent responses seamlessly trigger deterministic fallback.
- **Verification:** Pytest with mocked model responses (valid, malformed JSON, exception, timeout, hallucinated lot ID).
- **Risks:** Strands `Agent` structured-output API nuances in v1.70.0.
- **Git Checkpoint:** `feat(backend): implement strands agent tools and fallback orchestrator`.

### Phase 8: Ollama Integration & Tool-Calling Verification
- **Objective:** Perform controlled, single-run verification of `OllamaModel(model_id="qwen2.5:3b")` tool-calling reliability and latency on local hardware, and calibrate configurable `AI_TIMEOUT_SECONDS` (currently an unverified `25s` initial proposal).
- **Dependencies:** Phase 7.
- **Modules:** CLI verification script in `backend/scripts/` (manual invocation only, never in CI/pytest loop), `.env` tuning.
- **Acceptance Criteria:** Document actual latency, JSON adherence, and tool-calling pass rate; verify thermal behavior; confirm live Strands + Ollama execution succeeds independently (**deterministic fallback output does not satisfy this check**).
- **Verification:** 1–3 bounded manual test runs with thermal cooldown checks.
- **Risks:** `qwen2.5:3b` may struggle with multi-step tool calling or exceed `25s` under CPU thermal limits -> calibrate timeout or use pre-fetched context + deterministic tools if needed.
- **Git Checkpoint:** `chore(backend): tune ollama tool calling and timeouts`.

### Phase 9: AI Recommendation APIs
- **Objective:** Add `ai_recommendations` SQLite model incrementally; expose `POST /api/recommendations/generate` and `GET /api/recommendations`.
- **Dependencies:** Phases 7 & 8.
- **Modules:** `app/models/allocation.py` (`AiRecommendation`), `app/api/recommendations.py`, `tests/test_recommendations_api.py`.
- **Acceptance Criteria:** Endpoint persists `AiRecommendation` rows (`pending_review`), clearly labels `source` (`strands_ollama` vs `deterministic_fallback`), and never modifies inventory.
- **Verification:** Pytest with mocked Ollama + manual smoke test against live Ollama.
- **Risks:** Slow generation blocking HTTP request (bounded by configurable `AI_TIMEOUT_SECONDS`).
- **Git Checkpoint:** `feat(backend): expose ai recommendation generation and listing apis`.

### Phase 10: Human-Approved Allocation & Distribution Workflows
- **Objective:** Add `allocation_plans`, `allocation_items`, and `distribution_records` SQLite models incrementally; implement `POST /api/recommendations/{id}/approve`, `POST /api/recommendations/{id}/reject`, `GET /api/allocations`, and `/api/distributions` CRUD/status transitions.
- **Dependencies:** Phase 9.
- **Modules:** `app/models/allocation.py` (`AllocationPlan`, `AllocationItem`, `DistributionRecord`), `app/services/allocation_service.py`, `app/api/{allocations,distributions}.py`, `tests/test_approval_transactions.py`.
- **Acceptance Criteria:** Backend business logic enforces human approval; approval atomically reserves stock; concurrent/over-stock approval returns `409`; delivery transitions `reserved -> distributed`; cancellation releases stock and reopens `quantity_allocated`.
- **Verification:** Pytest concurrency/rollback tests and full request-to-delivery lifecycle test.
- **Risks:** SQLite lock contention under rapid requests (`busy_timeout=5000` + `BEGIN IMMEDIATE` mitigates).
- **Git Checkpoint:** `feat(backend): implement human approval and distribution tracking`.

### Phase 11: Frontend-Backend Integration (Coordinate with Vibushini)
- **Objective:** Connect React frontend to FastAPI backend via approved Vite `/api` proxy (or `VITE_API_BASE_URL`) and wire coordinator UI views developed in parallel after Phase 3.
- **Dependencies:** Phase 10 + Phase 3 contract alignment with Vibushini on `feature/frontend` / `main`.
- **Frontend Files Requiring Modification (Owned by Vibushini):**
  - `frontend/vite.config.ts` (recommended `/api` proxy to `http://127.0.0.1:8000` for local dev, subject to Vibushini's approval)
  - `frontend/src/services/reliefService.ts` (add `httpReliefService` + mock/backend toggle via `VITE_USE_MOCK_API` or `VITE_API_BASE_URL`, parse FastAPI `detail` errors into `ReliefServiceError`)
  - `frontend/src/services/donationService.ts` (add `httpDonationService` + mock/backend toggle + error parsing)
  - New services (`inventoryService.ts`, `recommendationService.ts`, `distributionService.ts`) and TypeScript types
  - Coordinator pages (`CoordinatorOverviewPage.tsx`, `RequestsPage.tsx`, `DonationsPage.tsx`, `AiRecommendationsPage.tsx`, `DistributionsPage.tsx`) replacing `PageScaffold` placeholders
- **LocalStorage Policy:** Do **not** auto-migrate browser `localStorage` records into SQLite. Keep mock mode and backend mode cleanly separated; provide a backend synthetic demo seed script for clean demonstrations.
- **Acceptance Criteria:** Submitting public forms persists to SQLite; coordinator portal displays live data, triggers AI recommendations, approves allocations, and completes distributions.
- **Git Checkpoint:** `feat(integration): connect frontend services to fastapi backend`.

### Phase 12: End-to-End Testing & Reliability Improvements
- **Objective:** Full E2E flow verification (public forms -> verification -> AI recommendation -> approval -> distribution), edge-case hardening, and separate verification of both live Strands/Ollama mode and offline deterministic fallback mode.
- **Dependencies:** Phase 11.
- **Acceptance Criteria:** All Pytest suites pass; frontend `npm run build` and `npm run lint` pass; live Strands+Ollama E2E run verified separately from offline deterministic fallback demo (fallback alone does not prove AI integration).
- **Git Checkpoint:** `test(e2e): verify full workflow and offline fallback`.

### Phase 13: Documentation & Demonstration Preparation
- **Objective:** Finalize `backend/README.md`, synthetic demo seed data, architecture diagram, and hackathon pitch/demo script (explicitly noting local-first architecture & pending AWS eligibility check).
- **Dependencies:** Phase 12.
- **Git Checkpoint:** `docs(backend): finalize setup guide and demo walkthrough`.

### Phase 14: Final Integration & Submission
- **Objective:** Merge tested `feature/backend-ai` and `feature/frontend` into `main` via PR/review, tag release, and prepare AWS Winter Hacks submission materials.
- **Dependencies:** Phase 13 & team sign-off.
- **Git Checkpoint:** `chore(release): integrate blanket run mvp into main`.

### Phase Compression Option (Time-Constrained Hackathon Schedule)
If hackathon deadlines tighten, phases can be cleanly combined without skipping tests:
- **Bundle A:** Phases 2 + 3 (Scaffolding + DB/Schemas)
- **Bundle B:** Phases 4 + 5 (Requests + Donations/Inventory)
- **Bundle C:** Phases 6 + 7 + 8 + 9 (Deterministic Matcher + Strands Agent + Ollama Verification + Recommendation API)
- **Bundle D:** Phases 10 + 11 (Approvals/Distributions + Frontend Integration)

---

## 4. Testing Strategy `[Proposed — Backend]`

- **Unit Tests:** Pydantic validation edge cases, state transition tables, deterministic priority scoring, constraint validation, and fallback recommender.
- **API & Transaction Tests:** FastAPI `TestClient` against isolated temporary SQLite databases (`tmp_path`), verifying HTTP codes (`200`, `201`, `404`, `409`, `422`), `CHECK` constraints, and rollback on insufficient stock.
- **Mocked AI Tests:** Deterministic mocks of Strands/Ollama to test valid structured output, malformed JSON, timeouts, and prompt injection resilience without stressing laptop thermals.
- **Manual Smoke Tests:** Minimal bounded live Ollama tests during Phase 8 and Phase 12 only.

---

## 5. Risks, Blockers & Pending Team Decisions

| Risk / Blocker | Impact | Mitigation |
|---|---|---|
| **Local `qwen2.5:3b` tool-calling reliability** | Model may emit malformed tool arguments or ignore schema | Keep tool signatures minimal (scalar args), cap iterations, and keep deterministic fallback as first-class path. |
| **Laptop thermal safety *(Unresolved Verification Requirement)*** | Sustained inference could overheat Ryzen 7 3700U; `AI_TIMEOUT_SECONDS=25` is an unverified initial proposal | Never run background LLM loops; trigger only on explicit coordinator click; cap context (`<= 10` requests) and keep timeout configurable until Phase 8 testing. |
| **Hackathon eligibility *(Unresolved Verification Requirement)*** | Judges/rules may require live AWS Bedrock or AWS cloud deployment rather than local-only Ollama | Verify official AWS Winter Hacks rules early; keep `OllamaModel` behind a clean factory so swapping to Bedrock takes < 15 lines if required. |
| **Frontend contract drift** | Coordinator UI is currently scaffolded placeholders | Align coordinator contracts in Phase 3 (early handoff) so Vibushini can build compatible pages in parallel; update `API_CONTRACT.md` via PR on any schema change. |
| **Demo-only coordinator access** | No authentication in MVP | Restrict app to trusted local environment (`127.0.0.1`, synthetic data only); add auth before any non-local deployment. |
| **Uninstalled backend packages in `.venv`** | `fastapi`, `sqlalchemy`, `pytest` may need installation in Phase 2 | Verify installed `.venv` packages at start of Phase 2 before scaffolding. |
| **Time constraints** | 14 phases is granular for a hackathon | Use the 4-bundle compression plan above if time narrows. |

### Pending Team Decisions
1. **Vibushini (Frontend Confirmation):** Confirm backend recommendations: omit `ai_assessment` when unassessed (never `null`), validation caps (`120` names, `80` city/locality, `500` notes, `1..10000` people, `1..100000` qty), and Vite `/api` proxy in `frontend/vite.config.ts`.
2. **Vibushini & Kavin (Early Phase 3 Alignment):** Finalize coordinator API schemas (`/api/inventory`, `POST /api/recommendations/generate`, `GET /api/recommendations`, `/approve|reject`, `/api/allocations`, `/api/distributions`) for parallel development.
3. **Kavin & Vibushini (Unresolved Verification):** Verify official AWS Winter Hacks eligibility requirements (local Ollama + Strands SDK vs AWS cloud deployment/Bedrock).
4. **Kavin (Unresolved Verification in Phase 8):** Verify laptop thermal behavior and actual `qwen2.5:3b` latency/tool-calling reliability to calibrate `AI_TIMEOUT_SECONDS`.
