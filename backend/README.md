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

