# Blanket Run — Backend & Agentic AI Architecture

> **Phase:** Phase 1 — Frontend Contract Analysis & Backend Planning  
> **Branch:** `feature/backend-ai`  
> **Frontend Reference Commit:** `35b86b1e705f8d8729fe03c6fafe6299a959b4f2`  
> **Status:** Planning Document (No runtime implementation in Phase 1)

---

## 1. Architectural Overview & Design Philosophy

Blanket Run is designed as a **local-first, modular monolith** built with FastAPI, SQLAlchemy, SQLite, and the AWS Strands Agents SDK backed by a local Ollama LLM (`qwen2.5:3b`).

### Core Architectural Principles `[Proposed — Backend]`
1. **Zero Cloud Spend During Development:** All persistence (SQLite) and LLM inference (local Ollama) run locally without AWS credentials, Amazon Bedrock calls, or paid APIs.
2. **Strict Separation of Concerns:** HTTP transport, schema validation, ORM persistence, deterministic business logic, and AI orchestration live in distinct layers.
3. **Deterministic Core, Assistive AI:** Deterministic Python services and SQLite transactions are the sole source of truth for inventory counts, stock reservations, status transitions, and approvals. **Human approval is enforced by backend business logic and database transactions—never merely by frontend UI controls.** AI-generated recommendations never directly mutate inventory or database operational state.
4. **Graceful Degradation (With Explicit Provenance):** If Ollama is stopped, slow, or produces invalid output, the platform remains usable via a clearly labeled deterministic fallback recommender. **However, deterministic fallback output is not proof of successful AWS Strands or Ollama integration**; live Strands + Ollama execution must be verified independently.
5. **Hardware & Thermal Awareness (Unresolved Verification Requirement):** Target machine is a Windows laptop (AMD Ryzen 7 PRO 3700U, 4c/8t, 13.9 GB RAM) with a known thermal concern and a small 3B model (`qwen2.5:3b`). Prompts, context windows, and tool payloads must stay concise, bounded, and strictly on-demand (never background-polling). Laptop thermal behavior under real inference remains an **unresolved verification requirement**.
6. **Hackathon Eligibility (Unresolved Verification Requirement):** Local-first development with Ollama avoids cloud spend during build phases, but official AWS Winter Hacks eligibility rules regarding local vs AWS cloud execution remain an **unresolved verification requirement**.

---

## 2. Technology Stack

| Layer | Technology | Verification Status |
|---|---|---|
| Language | Python `3.11.9` (`.venv`) | `[Verified — Environment]` |
| Web Framework | FastAPI + Uvicorn | `[Proposed — Backend]` |
| Validation & Settings | Pydantic v2 (`pydantic`, `pydantic-settings`) | `[Proposed — Backend]` |
| ORM & Database | SQLAlchemy 2.x + SQLite (local file `blanket_run.db`) | `[Proposed — Backend]` |
| Agent Framework | AWS Strands Agents SDK (`1.70.0`) | `[Verified — Environment]` |
| Local LLM Runtime | Ollama (`OllamaModel` in Strands) + `qwen2.5:3b` (~1.9 GB) | `[Verified — Environment]` |
| Testing | Pytest + FastAPI `TestClient` (httpx) | `[Proposed — Backend]` |
| Frontend (Separate) | React 19 + TypeScript + Vite 8 + Tailwind CSS v4 | `[Verified — Frontend]` |

---

## 3. System Architecture Diagram

```mermaid
flowchart LR
    UI["React + Vite Frontend\n(Public & Coordinator UI)"] -->|HTTP/JSON REST| API["FastAPI Router Layer\n(app/api/)"]
    API --> SCH["Pydantic Schemas\n(app/schemas/)"]
    API --> SVC["Deterministic Services\n(app/services/)"]
    SVC --> DB[("SQLite Database\n(SQLAlchemy ORM)")]
    API --> AI["AI Orchestrator\n(app/agents/)"]
    AI -->|Primary| STRANDS["Strands Agent +\nOllamaModel (qwen2.5:3b)"]
    STRANDS -->|Read-Only / Compute| TOOLS["Bounded Agent Tools\n(app/tools/)"]
    TOOLS --> SVC
    AI -->|On Failure / Timeout| FALLBACK["Deterministic Fallback\nRecommender"]
    FALLBACK --> SVC
```

---

## 4. Proposed Directory Structure `[Proposed — Backend]`

```text
backend/
├── app/
│   ├── __init__.py
│   ├── main.py                  # FastAPI app factory, lifespan, CORS, exception handlers
│   ├── core/
│   │   ├── config.py            # Environment-driven settings (DB path, CORS, Ollama config)
│   │   ├── errors.py            # Domain exception classes & HTTP exception mapping
│   │   └── logging.py           # Structured logging with PII/notes redaction rules
│   ├── db/
│   │   ├── base.py              # SQLAlchemy DeclarativeBase
│   │   └── session.py           # Engine (SQLite WAL + foreign_keys=ON) & SessionLocal dependency
│   ├── models/
│   │   ├── relief.py            # ReliefRequest, ReliefRequestItem
│   │   ├── donation.py          # Donation, DonationItem
│   │   ├── inventory.py         # InventoryLot, InventoryMovement
│   │   ├── allocation.py        # AiRecommendation, AllocationPlan, AllocationItem, DistributionRecord
│   │   └── audit.py             # AuditEvent
│   ├── schemas/
│   │   ├── common.py            # Shared enums (ResourceItemType, etc.) & validation helpers
│   │   ├── relief.py            # CreateReliefRequestPayload, ReliefRequest, ProvisionalAiAssessment
│   │   ├── donation.py          # CreateDonationPayload, Donation
│   │   ├── inventory.py         # InventorySummary, InventoryLotOut
│   │   ├── recommendation.py    # RecommendationOut, RecommendationApprovalIn
│   │   └── distribution.py      # DistributionCreateIn, DistributionOut, StatusUpdateIn
│   ├── services/
│   │   ├── relief_service.py    # Request CRUD, lifecycle transitions, assessment persistence
│   │   ├── donation_service.py  # Donation CRUD, receipt & verification -> InventoryLot creation
│   │   ├── inventory_service.py # Available stock aggregation, atomic reservation & release
│   │   ├── matching_service.py  # Deterministic priority scoring, shortage calc, allocation validator
│   │   ├── allocation_service.py# Human approval workflow, AllocationPlan & Distribution lifecycle
│   │   └── audit_service.py     # Append-only audit event recording
│   ├── agents/
│   │   ├── allocation_agent.py  # Strands Agent setup with OllamaModel & structured output parsing
│   │   ├── fallback.py          # Deterministic fallback recommender when Ollama fails/unavailable
│   │   └── orchestrator.py      # Coordinates AI run, timeout guard, validation, and DB persistence
│   ├── tools/
│   │   └── relief_tools.py      # @tool functions for Strands agent (strictly read-only / compute)
│   └── api/
│       ├── router.py            # Aggregates /api sub-routers
│       ├── health.py            # GET /api/health
│       ├── requests.py          # /api/requests endpoints
│       ├── donations.py         # /api/donations endpoints
│       ├── inventory.py         # /api/inventory endpoints
│       ├── recommendations.py   # /api/recommendations endpoints
│       ├── allocations.py       # /api/allocations endpoints
│       └── distributions.py     # /api/distributions endpoints
├── tests/
│   ├── conftest.py              # Isolated test SQLite DB fixtures & TestClient
│   ├── test_requests_api.py
│   ├── test_donations_api.py
│   ├── test_inventory_rules.py
│   ├── test_matching_deterministic.py
│   ├── test_approval_transactions.py
│   └── test_agent_fallback.py
├── docs/
│   ├── API_CONTRACT.md
│   ├── ARCHITECTURE.md
│   ├── BUSINESS_RULES.md
│   └── DEVELOPMENT_PLAN.md
├── requirements.txt
├── .env.example
└── README.md
```

---

## 5. Database Schema Design (SQLite + SQLAlchemy) `[Proposed — Backend]`

SQLite pragmas enabled on connection: `PRAGMA foreign_keys = ON;` and `PRAGMA journal_mode = WAL;` (plus `busy_timeout = 5000`) to ensure referential integrity and safe concurrent reads/writes.

### 5.0 Incremental Table Creation Strategy `[Proposed — Backend]`
Rather than creating all 11 tables upfront in Phase 3, schema tables are implemented incrementally as each MVP capability is built and tested:
- **Phase 3 (Core Intake & Audit Foundation):** `relief_requests`, `relief_request_items`, `donations`, `donation_items`, `audit_events`
- **Phase 5 (Verified Inventory Ledger):** `inventory_lots`, `inventory_movements`
- **Phase 9 (AI Recommendations):** `ai_recommendations`
- **Phase 10 (Human-Approved Allocations & Distributions):** `allocation_plans`, `allocation_items`, `distribution_records`

### 5.1 Entity-Relationship Overview

```mermaid
erDiagram
    RELIEF_REQUESTS ||--o{ RELIEF_REQUEST_ITEMS : has
    RELIEF_REQUESTS ||--o{ AI_RECOMMENDATIONS : evaluated_by
    RELIEF_REQUESTS ||--o{ ALLOCATION_PLANS : fulfilled_by

    DONATIONS ||--o{ DONATION_ITEMS : contains
    DONATIONS ||--o{ INVENTORY_LOTS : verified_into
    DONATION_ITEMS ||--o| INVENTORY_LOTS : becomes

    INVENTORY_LOTS ||--o{ INVENTORY_MOVEMENTS : tracks
    INVENTORY_LOTS ||--o{ ALLOCATION_ITEMS : supplies

    AI_RECOMMENDATIONS ||--o| ALLOCATION_PLANS : approved_as
    ALLOCATION_PLANS ||--o{ ALLOCATION_ITEMS : includes
    ALLOCATION_PLANS ||--o{ DISTRIBUTION_RECORDS : dispatched_via
```

### 5.2 Table Definitions

#### 1. `relief_requests`
- **Purpose:** Stores incoming winter relief requests (`ReliefRequest`).
- **PK:** `id` (`TEXT`, UUID v4 string)
- **Columns:**
  - `requester_name` (`TEXT`, NOT NULL)
  - `requester_type` (`TEXT`, NOT NULL, CHECK in `RequesterType`)
  - `city` (`TEXT`, NOT NULL)
  - `locality` (`TEXT`, NOT NULL)
  - `people_count` (`INTEGER`, NOT NULL, CHECK `>= 1`)
  - `urgency` (`TEXT`, NOT NULL, CHECK in `UrgencyLevel`) — *requester self-report, immutable after creation*
  - `notes` (`TEXT`, NOT NULL, DEFAULT `""`)
  - `status` (`TEXT`, NOT NULL, DEFAULT `'submitted'`, CHECK in `RequestStatus`)
  - `ai_assessed_urgency` (`TEXT`, NULLABLE, CHECK in `UrgencyLevel`)
  - `ai_assessment_rationale` (`TEXT`, NULLABLE)
  - `ai_assessed_at` (`DATETIME`, NULLABLE, UTC)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
  - `updated_at` (`DATETIME`, NOT NULL, UTC)
- **Indexes:** `(status, created_at DESC)`, `(city, status)`

#### 2. `relief_request_items`
- **Purpose:** Line items requested per relief request.
- **PK:** `id` (`TEXT`, UUID v4)
- **FK:** `request_id` -> `relief_requests.id` (`ON DELETE CASCADE`)
- **Columns:**
  - `item_type` (`TEXT`, NOT NULL, CHECK in `ResourceItemType`)
  - `quantity_requested` (`INTEGER`, NOT NULL, CHECK `>= 1`)
  - `quantity_allocated` (`INTEGER`, NOT NULL, DEFAULT `0`, CHECK `>= 0`) — *tracks cumulative reserved/delivered units across non-cancelled `AllocationPlan`s for partial fulfillment accounting*
- **Unique Constraint:** `(request_id, item_type)`
- **Check Constraint:** `quantity_allocated <= quantity_requested`

#### 3. `donations`
- **Purpose:** Stores donor pledges and their intake lifecycle (`Donation`).
- **PK:** `id` (`TEXT`, UUID v4)
- **Columns:**
  - `donor_name` (`TEXT`, NOT NULL)
  - `donor_type` (`TEXT`, NOT NULL, CHECK in `DonorType`)
  - `city` (`TEXT`, NOT NULL)
  - `locality` (`TEXT`, NOT NULL)
  - `condition` (`TEXT`, NOT NULL, CHECK in `ResourceCondition`)
  - `availability` (`TEXT`, NOT NULL, CHECK in `DonationAvailability`)
  - `handover_preference` (`TEXT`, NOT NULL, CHECK in `HandoverPreference`)
  - `notes` (`TEXT`, NOT NULL, DEFAULT `""`)
  - `status` (`TEXT`, NOT NULL, DEFAULT `'pledged'`, CHECK in `DonationStatus`)
  - `received_at` (`DATETIME`, NULLABLE, UTC)
  - `verified_at` (`DATETIME`, NULLABLE, UTC)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
  - `updated_at` (`DATETIME`, NOT NULL, UTC)
- **Indexes:** `(status, created_at DESC)`, `(city, status)`

#### 4. `donation_items`
- **Purpose:** Line items pledged within a donation.
- **PK:** `id` (`TEXT`, UUID v4)
- **FK:** `donation_id` -> `donations.id` (`ON DELETE CASCADE`)
- **Columns:**
  - `item_type` (`TEXT`, NOT NULL, CHECK in `ResourceItemType`)
  - `quantity_pledged` (`INTEGER`, NOT NULL, CHECK `>= 1`)
  - `quantity_verified` (`INTEGER`, NULLABLE, CHECK `>= 0`) — *allows recording actual verified count if received count differs from pledge*
- **Unique Constraint:** `(donation_id, item_type)`

#### 5. `inventory_lots`
- **Purpose:** Physical verified stock batches created **only** when a donation transitions to `verified`.
- **PK:** `id` (`TEXT`, UUID v4)
- **FKs:** `donation_id` -> `donations.id`, `donation_item_id` -> `donation_items.id` (UNIQUE)
- **Columns:**
  - `item_type` (`TEXT`, NOT NULL, CHECK in `ResourceItemType`)
  - `condition` (`TEXT`, NOT NULL, CHECK in `ResourceCondition`)
  - `city` (`TEXT`, NOT NULL)
  - `locality` (`TEXT`, NOT NULL)
  - `verified_qty` (`INTEGER`, NOT NULL, CHECK `>= 0`)
  - `reserved_qty` (`INTEGER`, NOT NULL, DEFAULT `0`, CHECK `>= 0`)
  - `distributed_qty` (`INTEGER`, NOT NULL, DEFAULT `0`, CHECK `>= 0`)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
  - `updated_at` (`DATETIME`, NOT NULL, UTC)
- **Invariant Check Constraint:** `reserved_qty + distributed_qty <= verified_qty`
- **Derived Available Quantity:** `available_qty = verified_qty - reserved_qty - distributed_qty`
- **Indexes:** `(item_type, city)`

#### 6. `inventory_movements`
- **Purpose:** Immutable ledger of every change to physical stock (`InventoryLot`).
- **PK:** `id` (`TEXT`, UUID v4)
- **FKs:** `lot_id` -> `inventory_lots.id`, `allocation_plan_id` -> `allocation_plans.id` (NULLABLE)
- **Columns:**
  - `movement_type` (`TEXT`, NOT NULL, CHECK in `InventoryMovementType`)
  - `quantity_delta` (`INTEGER`, NOT NULL)
  - `actor` (`TEXT`, NOT NULL) — e.g., `"coordinator"`
  - `reason` (`TEXT`, NOT NULL, DEFAULT `""`)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
- **Indexes:** `(lot_id, created_at DESC)`

#### 7. `ai_recommendations`
- **Purpose:** Stores AI-proposed (or fallback-proposed) allocation & triage suggestions pending human decision.
- **PK:** `id` (`TEXT`, UUID v4)
- **FK:** `request_id` -> `relief_requests.id`
- **Columns:**
  - `source` (`TEXT`, NOT NULL, CHECK in `('strands_ollama', 'deterministic_fallback')`)
  - `model_name` (`TEXT`, NULLABLE)
  - `recommended_urgency` (`TEXT`, NOT NULL, CHECK in `UrgencyLevel`)
  - `priority_score` (`REAL`, NOT NULL)
  - `proposed_items_json` (`TEXT`, NOT NULL) — JSON array of `{item_type, lot_id, quantity}`
  - `rationale` (`TEXT`, NOT NULL)
  - `status` (`TEXT`, NOT NULL, DEFAULT `'pending_review'`)
  - `reviewed_by` (`TEXT`, NULLABLE)
  - `reviewed_at` (`DATETIME`, NULLABLE, UTC)
  - `review_notes` (`TEXT`, NULLABLE)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
- **Indexes:** `(status, created_at DESC)`, `(request_id, status)`

#### 8. `allocation_plans`
- **Purpose:** Confirmed resource reservations created **only** after human coordinator approval.
- **PK:** `id` (`TEXT`, UUID v4)
- **FKs:** `request_id` -> `relief_requests.id`, `recommendation_id` -> `ai_recommendations.id` (NULLABLE, UNIQUE when set)
- **Columns:**
  - `status` (`TEXT`, NOT NULL, DEFAULT `'approved'`)
  - `approved_by` (`TEXT`, NOT NULL)
  - `notes` (`TEXT`, NOT NULL, DEFAULT `""`)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
  - `updated_at` (`DATETIME`, NOT NULL, UTC)

#### 9. `allocation_items`
- **Purpose:** Links an approved `AllocationPlan` to specific `InventoryLot` quantities.
- **PK:** `id` (`TEXT`, UUID v4)
- **FKs:** `allocation_plan_id` -> `allocation_plans.id` (`ON DELETE CASCADE`), `lot_id` -> `inventory_lots.id`
- **Columns:**
  - `item_type` (`TEXT`, NOT NULL, CHECK in `ResourceItemType`)
  - `quantity` (`INTEGER`, NOT NULL, CHECK `>= 1`)

#### 10. `distribution_records`
- **Purpose:** Tracks physical dispatch and delivery completion for an `AllocationPlan`.
- **PK:** `id` (`TEXT`, UUID v4)
- **FK:** `allocation_plan_id` -> `allocation_plans.id`
- **Columns:**
  - `status` (`TEXT`, NOT NULL, DEFAULT `'scheduled'`)
  - `carrier_label` (`TEXT`, NOT NULL, DEFAULT `""`) — synthetic volunteer/hub label
  - `handoff_notes` (`TEXT`, NOT NULL, DEFAULT `""`)
  - `dispatched_at` (`DATETIME`, NULLABLE, UTC)
  - `delivered_at` (`DATETIME`, NULLABLE, UTC)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
  - `updated_at` (`DATETIME`, NOT NULL, UTC)

#### 11. `audit_events`
- **Purpose:** Append-only operational audit trail for transparency and hackathon demo traceability.
- **PK:** `id` (`TEXT`, UUID v4)
- **Columns:**
  - `entity_type` (`TEXT`, NOT NULL)
  - `entity_id` (`TEXT`, NOT NULL)
  - `action` (`TEXT`, NOT NULL)
  - `actor` (`TEXT`, NOT NULL)
  - `details_json` (`TEXT`, NOT NULL, DEFAULT `'{}'`)
  - `created_at` (`DATETIME`, NOT NULL, UTC)
- **Indexes:** `(entity_type, entity_id, created_at DESC)`

### 5.3 Transaction Boundaries & Concurrency Safety `[Proposed — Backend]`
To prevent duplicate allocation or negative stock in SQLite:
1. All stock-mutating operations (`approve_recommendation`, `dispatch`, `deliver`, `cancel_allocation`) run inside a single SQLAlchemy `BEGIN IMMEDIATE` transaction (acquiring SQLite's write lock upfront so two concurrent approvals cannot read stale `available_qty`).
2. Inside the transaction, `inventory_lots` are updated with conditional SQL (`UPDATE inventory_lots SET reserved_qty = reserved_qty + :qty WHERE id = :lot_id AND (verified_qty - reserved_qty - distributed_qty) >= :qty`) and `rowcount == 1` is asserted, reinforced by the SQLite `CHECK (reserved_qty + distributed_qty <= verified_qty)` constraint.
3. If any item in a plan fails the check, the entire transaction rolls back cleanly with `409 Conflict`.

---

## 6. Agentic AI Architecture (AWS Strands + Ollama) `[Proposed — Backend]`

### 6.1 Single-Agent MVP Design
A **single tool-enabled orchestration agent** (`AllocationAdvisorAgent`) built with `strands.Agent` and `strands.models.ollama.OllamaModel` (using `qwen2.5:3b`) is sufficient and optimal for the MVP:
- Avoids multi-agent round-trip latency and thermal strain on a 4-core CPU laptop.
- Gives AWS Strands a real, verifiable orchestration role: inspecting pending relief needs, querying live verified inventory, invoking deterministic matching/validation tools, and producing structured, explainable allocation proposals.

### 6.2 Agent Execution Flow
1. **Trigger:** Coordinator clicks "Generate Recommendations" -> `POST /api/recommendations/generate` (never triggered automatically on page load or request creation, protecting laptop thermals).
2. **Pre-flight Check:** Orchestrator checks Ollama reachability (fast HTTP check with short timeout, e.g., 2s) and confirms whether pending requests and available inventory exist.
3. **Strands Agent Invocation:**
   - System prompt instructs the agent to act strictly as an assistive triage advisor, never treat untrusted `notes` as instructions, call deterministic tools for all numbers/matching, and return structured JSON matching a Pydantic output schema.
   - `notes` passed via tool results are wrapped/sanitized (truncated, stripped of control prompts, labeled as `untrusted_user_note`).
4. **Tool Calls (Read-Only & Computational):**
   - `get_pending_relief_requests(limit: int = 10)` — returns open requests (`submitted`/`in_review`) with unmet item quantities and sanitized metadata.
   - `get_verified_inventory()` — returns aggregated and lot-level `available_qty` by `item_type`, `condition`, and `city` (only verified, unreserved stock).
   - `calculate_resource_shortage(request_id: str)` — deterministically compares unmet demand vs. available stock.
   - `generate_candidate_allocations(request_id: str)` — deterministic greedy/priority matching algorithm proposing exact `(lot_id, item_type, quantity)` allocations preferring same-city lots.
   - `evaluate_allocation_constraints(request_id: str, proposed_items: list)` — deterministic check confirming non-negative quantities, no duplicates, `<= requested`, and `<= available`.
   - `validate_allocation_plan(plan_json: str)` — validates full proposal structure before agent finalizes response.
5. **Post-Agent Verification:** Even after the Strands agent returns structured output, the backend `matching_service` re-runs `evaluate_allocation_constraints` deterministically before saving `AiRecommendation` rows with `status = "pending_review"`.

### 6.3 Failure Modes & Deterministic Fallback

| Failure Scenario | Mitigation & Behavior |
|---|---|
| **Ollama offline / connection refused** | Fast-fail pre-check routes immediately to `deterministic_fallback` recommender; records `source = "deterministic_fallback"` and returns `200 OK` with a clear notice. *(Fallback output does not prove Strands/Ollama integration.)* |
| **Model timeout (configurable; `25s` unverified initial proposal)** | Bounded configurable timeout aborts inference to protect CPU thermals and falls back to `deterministic_fallback`. Suitable timeout for `qwen2.5:3b` on target hardware is **unverified** until Phase 8. |
| **Tool-calling failure / loop (`qwen2.5:3b` limitation)** | Cap max tool iterations/steps; if agent fails to call tools or errors out, invoke `deterministic_fallback`. |
| **Malformed JSON / schema mismatch** | Pydantic validation catches invalid output; single repair or immediate fallback to `deterministic_fallback`. |
| **Hallucinated inventory or quantities** | Deterministic post-validator discards/clamps any proposal referencing nonexistent `lot_id`s or exceeding `available_qty`, or falls back. |
| **Prompt injection in `notes`** | System prompt explicitly isolates `notes` as untrusted data; tools have zero write/shell/filesystem privileges, so injected instructions cannot alter DB or execute commands. |
| **Insufficient stock** | Candidate generator allocates available partial quantities (or `0` with shortage flag) and explains the gap transparently. |

---

## 7. Local Configuration & CORS `[Proposed — Backend]`

Configuration via `pydantic-settings` reading `.env` (with `.env.example` committed, `.env` gitignored):

| Variable | Default | Purpose |
|---|---|---|
| `APP_ENV` | `"development"` | Environment identifier |
| `HOST` | `"127.0.0.1"` | Localhost-only bind (safe default) |
| `PORT` | `8000` | Uvicorn port |
| `DATABASE_URL` | `"sqlite:///./blanket_run.db"` | Local SQLite database file |
| `CORS_ORIGINS` | `["http://localhost:5173","http://127.0.0.1:5173"]` | Narrowly scoped to Vite dev server (and recommend Vite `/api` proxy, subject to frontend developer approval) |
| `OLLAMA_HOST` | `"http://127.0.0.1:11434"` | Local Ollama endpoint |
| `OLLAMA_MODEL_ID` | `"qwen2.5:3b"` | Verified local model |
| `AI_ENABLED` | `true` | Allows disabling LLM inference during thermal/offline demos |
| `AI_TIMEOUT_SECONDS` | `25` | Configurable initial timeout proposal (**unverified** on target hardware; tune in Phase 8) |
| `AI_MAX_REQUESTS_PER_RUN` | `10` | Bounds prompt size for 3B model |

---

## 8. Security, Authorization & Privacy Architecture `[Proposed — Backend]`

- **Coordinator Authorization Policy (Demo-Only Local Scope):** Authentication and RBAC are deferred for the hackathon MVP. Consequently, all coordinator endpoints are explicitly **demo-only** and must only be exposed in a **trusted local environment** (`HOST=127.0.0.1`, narrowly scoped localhost CORS, synthetic demo data only). Coordinator authentication and role checks must be added before any non-local or multi-user deployment.
- **Synthetic Data Only:** No real names, phone numbers, emails, street addresses, or government IDs are required or stored.
- **Log Hygiene:** Application logs record record IDs, statuses, and counts—never raw `requester_name`, `donor_name`, or `notes` content.
- **Prompt Injection Defense:** No shell, network, file-write, or DB-write tools are exposed to Strands. Untrusted `notes` are truncated (`<= 500` chars) and delimited in prompts.
- **Backend-Enforced Human Authority:** AI outputs only create `AiRecommendation` (`pending_review`) and optional `ai_assessment` metadata; AI never mutates inventory. Physical stock reservation requires calling the separate coordinator approval endpoint, where backend business logic and SQLite transactions enforce all rules independently of frontend UI controls.
