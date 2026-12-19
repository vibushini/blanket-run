# Blanket Run

**Team:** `KV_sparkz` — **Kavin** & **Vibushini J R**
**Event:** AWS Winter Hacks
**Type:** Local-first winter relief coordination prototype (synthetic demonstration data only)

Blanket Run coordinates winter relief requests and resource donations through a React + TypeScript frontend and a FastAPI + SQLite backend, combining deterministic resource matching with human-in-the-loop approval and an optional AWS Strands Agents SDK + local Ollama integration.

---

## Problem Statement & Proposed Solution

During winter cold waves, community shelters and relief hubs submit urgent requests for blankets, winter coats, thermal wear, and winter kits while donors pledge supplies. Without structured verification and reservation accounting, pledged items can be double-counted or over-allocated.

**Blanket Run** solves this by:
- Separating **pledged**, **received (unverified)**, **verified**, **reserved**, **available**, and **distributed** inventory (`verified = available + reserved + distributed`).
- Running a **deterministic resource matching engine** that prioritizes requests by urgency tier (`critical > high > medium > low`), people count, age, and outstanding demand, and prefers `same_locality` > `same_city` > `nonlocal` stock.
- Enforcing **human-in-the-loop approval** with atomic SQLite `BEGIN IMMEDIATE` transactions before any stock is reserved or dispatched.
- Providing an **optional, read-only AWS Strands Agents SDK + local Ollama (`qwen2.5:3b`)** advisor (`AI_ENABLED=false` by default; live LLM inference remains unverified due to hardware thermal constraints).

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons
- **Backend:** Python 3.11, FastAPI, SQLAlchemy 2, SQLite (WAL mode, foreign keys enabled), Pydantic v2
- **AI / Agentic Layer (Optional):** AWS Strands Agents SDK (`1.70.0`), Ollama Python client (`0.6.5`), `qwen2.5:3b`

---

## Architecture & Workflow

1. **Public Intake:** Requesters submit relief requests (`POST /api/requests`); donors submit pledges (`POST /api/donations`). Pledges have zero impact on available stock.
2. **Physical Verification:** Coordinators mark donations `received` and then `verified` with explicit `verified_items` quantities (`PATCH /api/donations/{id}/status`), creating `InventoryLot` records.
3. **Deterministic Matching & Recommendations:** `POST /api/recommendations/generate` runs deterministic matching with an in-memory stock budget and persists `AiRecommendation` rows (`pending_review`).
4. **Human Approval:** Coordinators approve (`POST /api/recommendations/{id}/approve`, with optional `items_override`) or reject (`POST /api/recommendations/{id}/reject`) proposals. Approval atomically reserves `InventoryLot` stock and creates an `AllocationPlan`.
5. **Distribution Lifecycle:** Coordinators schedule (`POST /api/distributions`), dispatch (`in_transit`), deliver (`delivered` -> moves `reserved_qty` to `distributed_qty` and marks the request `completed` only when all requested quantities are delivered), or cancel (`cancelled` -> releases `reserved_qty`).

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for Mermaid architecture and sequence diagrams.

---

## Local Setup (Windows)

> **Note:** Local SQLite databases are excluded from Git and are not included in a fresh clone.

### 1. Backend Setup
```powershell
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
copy backend\.env.example backend\.env
python -c "from backend.app.db.session import init_db; init_db()"
```
Keep `AI_ENABLED=false` in `backend/.env` for safe deterministic demonstration.

### 2. Frontend Setup
```powershell
cd frontend
npm.cmd ci
```

### 3. Start Servers
- **Backend** (from repository root):
  ```powershell
  .\.venv\Scripts\Activate.ps1
  python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
  ```
- **Frontend** (from `frontend/`):
  ```powershell
  npm.cmd run dev
  ```

### 4. Endpoints
- **Application UI:** `http://127.0.0.1:5173`
- **Health Check:** `http://127.0.0.1:8000/api/health`
- **Swagger Docs:** `http://127.0.0.1:8000/docs`

### 5. Testing Commands
- **Backend:** `.\.venv\Scripts\python.exe -m pytest backend/tests -q`
- **Frontend:** `cd frontend; npm.cmd run lint; npm.cmd run build; node --experimental-strip-types src/services/apiAdapters.test.ts`

---

## Current Limitations

- Local-first hackathon prototype, not production-ready; no authentication or RBAC.
- `AI_ENABLED=false` is used for verified demonstrations; live Strands + Ollama (`qwen2.5:3b`) inference and tool calling remain unverified due to laptop thermal constraints.
- True simultaneous multi-user concurrency and AWS cloud deployment remain unverified; no AWS cloud services are deployed.
- Some frontend UI labels still reference local/mock wording, and superseded recommendations are simplified to a `rejected` badge in the UI.
- Synthetic demonstration data only.
- Official hackathon eligibility and mandatory AWS requirements remain unconfirmed.
- Some frontend donor/lot references and review history metadata remain incomplete.

---

## Team Contributions

- **Kavin:** Backend architecture, SQLite database & transactions, deterministic matching engine, Strands/Ollama integration, full-stack integration, and technical verification.
- **Vibushini J R:** Frontend architecture, UI/UX design, public intake forms, coordinator dashboard, and frontend workflows.

---

## Detailed Documentation

- [System Architecture](docs/ARCHITECTURE.md)
- [Testing & Verification Report](docs/TESTING_REPORT.md)
- [4–5 Minute Demo Guide](docs/DEMO_GUIDE.md)
- [Backend README](backend/README.md) & [Frontend README](frontend/README.md)
- [API Contract](backend/docs/API_CONTRACT.md) & [Coordinator API Contract](backend/docs/COORDINATOR_API_CONTRACT.md)
- [Business Rules](backend/docs/BUSINESS_RULES.md)
