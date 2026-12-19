# Blanket Run — Backend

Local-first, demo-only FastAPI backend for the Blanket Run winter relief coordination prototype.

## Limitations

- **Demo-Only & Local-Only:** Designed strictly for local hackathon demonstration using synthetic data. No authentication, production security controls, or emergency dispatch capabilities are enabled.

## Local Setup (Windows)

1. Activate the virtual environment from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
```

2. Install dependencies (for future developers; already installed in the verified workspace):

```powershell
pip install -r backend/requirements.txt
```

3. Optional configuration: copy `backend/.env.example` to `backend/.env` if you need to override defaults (`APP_NAME`, `APP_VERSION`, `APP_ENV`, `API_PREFIX`, `LOG_LEVEL`, `CORS_ORIGINS`).

## Running the Server

Start Uvicorn from the repository root:

```powershell
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

- **Health endpoint:** `http://127.0.0.1:8000/api/health`
- **Swagger documentation:** `http://127.0.0.1:8000/docs`

## Running Tests

Run the test suite from the repository root:

```powershell
python -m pytest backend/tests -q
```

## Database Initialization

Before calling database-backed endpoints locally, initialize the SQLite schema explicitly from the repository root:

```powershell
python -c "from backend.app.db.session import init_db; init_db()"
```

## Implemented Relief Request Endpoints

- `POST /api/requests` (`201 Created`): Create a synthetic relief request (`status="submitted"`, `ai_assessment` omitted when unassessed).
- `GET /api/requests` (`200 OK`): List relief requests ordered newest first (bare JSON array).
- `GET /api/requests/{request_id}` (`200 OK` | `404 Not Found`): Retrieve a single relief request.
- `PATCH /api/requests/{request_id}/status` (`200 OK` | `404` | `409 Conflict`): Permitted transitions only (`submitted -> in_review`, `submitted -> cancelled`, `in_review -> cancelled`). Direct `approved`, `dispatched`, `completed`, and reopening `cancelled` requests are blocked.

## Deterministic Resource Matching Engine (Phase 6)

Implemented in `backend/app/services/matching_service.py` with typed schemas in `backend/app/schemas/matching.py`:

- **Strictly Read-Only:** Reads `submitted`/`in_review` requests and `InventoryLot`s (`available_qty = verified_qty - reserved_qty - distributed_qty > 0`) using loaded request and inventory data with an in-memory stock budget. Never mutates DB state or calls external AI.
- **Prioritization:** Urgency tier (`critical > high > medium > low`) dominates bounded secondary weights (`people_count`, request age, outstanding volume) so higher urgency is never overridden. Ties break deterministically by `created_at ASC, id ASC`.
- **Location Preference:** Prefers `same_locality` > `same_city` > `nonlocal` via case-insensitive string matching (not geographic distance calculation).
- **Strands Integration:** `run_deterministic_matching()` and `match_single_request()` are ready to back Phase 7 read-only Strands `@tool` functions.

## Strands Agent, Local Ollama & AI Recommendations (Phases 7–9)

- **Read-Only Strands Tools (`backend/app/tools/relief_tools.py`):** Four `@tool` functions (`get_eligible_requests_summary`, `get_available_inventory_summary`, `get_deterministic_matching_proposals`, `get_outstanding_demand_and_shortages`) bound to a precomputed, immutable `MatchingContext` (no SQLAlchemy `Session` in tools, no PII/notes exposed, bounded by `AI_MAX_TOOL_CALLS=6`).
- **Local Ollama Adapter (`backend/app/agents/ollama_adapter.py`):** Lazy-initialized `strands.models.ollama.OllamaModel` targeting `OLLAMA_HOST=http://127.0.0.1:11434`, `OLLAMA_MODEL_ID=qwen2.5:3b`, `AI_TIMEOUT_SECONDS=25.0`, `AI_MAX_TOKENS=800`, `AI_NUM_CTX=4096`, `AI_TEMPERATURE=0.1`, and `AI_ENABLED=false` by default (deterministic-only mode).
- **Recommendation APIs (`backend/app/api/recommendations.py`):**
  - `POST /api/recommendations/generate`: Generates `AiRecommendation` rows (`pending_review`) with truthful provenance (`strands_ollama`, `deterministic_fallback`, or `ai_disabled`). `regenerate=false` avoids duplicate `pending_review` rows; `regenerate=true` marks prior `pending_review` rows `superseded` while preserving reviewed rows.
  - `GET /api/recommendations`: Lists recommendations newest-first (optional `?status=` filter).

## Human Approval, Allocations & Distributions (Phase 10)

- `POST /api/recommendations/{id}/approve`: Atomically revalidates live `InventoryLot.available_qty` and remaining `outstanding_qty` inside a `BEGIN IMMEDIATE` transaction, reserves stock (`reserved_qty += qty`), creates `AllocationPlan` + `AllocationItem`s + `InventoryMovement`s, and marks the recommendation `approved` (or `modified` when `items_override` is provided).
- `POST /api/recommendations/{id}/reject`: Marks a `pending_review` recommendation `rejected` with zero inventory impact.
- `GET /api/allocations`: Lists `AllocationPlan`s newest-first.
- `POST /api/distributions`, `GET /api/distributions`, `PATCH /api/distributions/{id}/status`: Schedules, dispatches (`in_transit`), delivers (`delivered` -> `reserved_qty -= qty`, `distributed_qty += qty`, marks `ReliefRequest` `completed` only when all requested quantities are delivered), or cancels (`cancelled` -> releases `reserved_qty` back to `available_qty`).

- **Outstanding Demand:** Requests with no outstanding quantities are excluded.
- **Snapshot Limitation:** Concurrent database-level snapshot consistency is not guaranteed. Future approval must revalidate stock atomically.

## Implemented Donation and Inventory Endpoints

- `POST /api/donations` (`201 Created`): Create a synthetic donation pledge (`status="pledged"`, unverified offer, not physical inventory).
- `GET /api/donations` (`200 OK`): List donations ordered newest first (bare JSON array).
- `GET /api/donations/{donation_id}` (`200 OK` | `404 Not Found`): Retrieve a single donation.
- `PATCH /api/donations/{donation_id}/status` (`200 OK` | `404` | `409 Conflict`): Transition `pledged -> received`, `received -> verified` (requires explicit `verified_items`, creates `InventoryLot` + `InventoryMovement` for positive quantities), or `pledged/received -> cancelled`.
- `GET /api/inventory` (`200 OK`): Category-level and overall inventory summary (`pledged_qty`, `received_unverified_qty`, `verified_qty`, `reserved_qty`, `distributed_qty`, `available_qty`) plus `donation_status_counts`.
- `GET /api/inventory/lots` (`200 OK`): List verified physical inventory lots.

Example `PATCH /api/donations/{donation_id}/status` verification payload:

```json
{
  "status": "verified",
  "verified_items": [
    { "item_type": "blanket", "quantity_verified": 7 },
    { "item_type": "winter_coat", "quantity_verified": 0 }
  ]
}
```

Example synthetic `POST /api/requests` payload:

```json
{
  "requester_name": "Demo Community Warming Hub",
  "requester_type": "shelter",
  "city": "Demo City",
  "locality": "North Market District",
  "people_count": 24,
  "items": [{ "item_type": "blanket", "quantity": 30 }],
  "urgency": "high",
  "notes": "Synthetic demo request"
}
```

## Database Initialization

The default database is backend/data/blanket_run.db.

Initialize the database from the repository root:

    python -c "from backend.app.db.session import init_db; init_db(); print('Database initialized successfully')"

SQLite uses foreign key enforcement, WAL mode and a 5000 ms busy timeout.

DATABASE_URL can be overridden using backend/.env.

SQLAlchemy create_all is for initial prototype schema creation only, not migrations.

Local database files are excluded from Git. Use synthetic data only.


## Phase 7-9 Verification Status

- Automated regression suite: 55 tests passed.
- Strands SDK imports and OllamaModel construction verified.
- SQLite recommendation table and partial unique index verified.
- Database integrity and foreign key checks passed.
- Live recommendation generation, reuse, regeneration,
  validation, and inventory safety verified with AI disabled.
- Local qwen2.5:3b model is installed.
- Real Ollama inference and Strands tool calling remain unverified
  due to laptop thermal constraints.
- Transport timeout is not a hard end-to-end agent deadline.
- Tool-budget exception propagation through the actual SDK
  execution loop remains unverified.
- Simultaneous recommendation service execution remains unverified.
- AI_ENABLED=false remains the safe default.
- Deterministic recommendations must not be represented as
  successful AI-generated recommendations.


## Phase 10 Verification Summary

- Implemented human-approved allocation plans and distribution lifecycle.
- Implemented atomic inventory reservation, release and delivery accounting.
- Implemented recommendation approval, modification and rejection.
- Implemented partial fulfillment and allocation cancellation.
- Automated regression suite: 65 passed.
- Live API verification: 21 successful response checks, including expected conflict responses.
- Development SQLite database: 11 tables.
- Database integrity check: passed.
- Foreign key violations: zero.
- Verified inventory conservation: 120 verified = 75 available + 0 reserved + 45 distributed.
- Synthetic relief request completed successfully.
- Allocation, distribution, inventory movements and audit events persisted successfully.

### Verification Limitations

- Independent-session conflict tests passed, but true simultaneous concurrency testing remains unverified.
- Recommendation snapshots may become stale; approval revalidates live stock and outstanding demand.
- Real Strands and Ollama inference and tool calling remain unverified due to laptop thermal constraints.
- Live lifecycle verification used AI_ENABLED=false and deterministic recommendations.
- Cancellation and rollback were verified through automated tests.
- Minor coordinator API documentation gaps remain.
- Authentication and RBAC are outside the current local demonstration scope.
- AWS cloud services were not used.

