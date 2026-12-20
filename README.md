<div align="center">

<img src="docs/assets/blanket-run-banner.svg" alt="Blanket Run — Every verified resource. Every meaningful delivery." width="100%" />

# Blanket Run

**Every verified resource. Every meaningful delivery.**

A local-first winter relief coordination prototype connecting verified supplies with prioritized relief needs through deterministic matching, optional agentic AI advisory, human approval, and distribution tracking.

**Team `KV_sparkz`** (Kavin & Vibushini J R) · **AWS Winter Hacks**

![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-Typed-3178C6?logo=typescript&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Backend-009688?logo=fastapi&logoColor=white)
![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-WAL%20Mode-003B57?logo=sqlite&logoColor=white)
![AWS Strands Agents SDK](https://img.shields.io/badge/AWS%20Strands%20SDK-1.70.0-FF9900)
![Ollama](https://img.shields.io/badge/Ollama-qwen2.5%3A3b-000000)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4-06B6D4?logo=tailwindcss&logoColor=white)

[Overview](#the-problem) · [Architecture](#system-architecture) · [Strands SDK](#aws-strands-agents-sdk-integration) · [Inventory Safety](#inventory-integrity--core-innovation) · [Results](#verified-engineering-results) · [Getting Started](#getting-started)

</div>

---

## The Problem

During winter cold waves, relief hubs receive urgent requests for blankets, winter coats, thermal wear, and winter kits while donors pledge supplies. Ad-hoc coordination often breaks down in four ways:
- **Fragmented coordination** across spreadsheets and messages with no shared lifecycle state.
- **Unverified pledges counted as available stock** before physical drop-off or inspection.
- **Double-counting and over-allocation** when multiple requests compete for the same limited inventory.
- **Limited visibility** into whether approved items are scheduled, in transit, or delivered.

## Our Solution

Blanket Run pairs a **React + TypeScript** frontend with a **FastAPI + SQLAlchemy + SQLite** backend:
- **Structured Intake:** Public forms for relief requests (`POST /api/requests`) and donation pledges (`POST /api/donations`).
- **Explicit Physical Verification:** Coordinators mark donations `received` and enter actual `verified_items` quantities (`PATCH /api/donations/{id}/status`), creating authoritative `InventoryLot` records.
- **Deterministic Resource Matching:** Prioritizes eligible requests by urgency tier, people count, age, and outstanding demand, preferring `same_locality` > `same_city` > `nonlocal` stock.
- **Optional AWS Strands Advisory:** Read-only Strands Agents SDK + local Ollama (`qwen2.5:3b`) advisor (`AI_ENABLED=false` by default) with automatic deterministic fallback.
- **Human-in-the-Loop Allocation & Distribution:** Coordinator approval atomically reserves stock in SQLite (`BEGIN IMMEDIATE`), followed by tracked scheduling, dispatch, delivery, and cancellation.

## Why Blanket Run Is Different

| Challenge | Ad-Hoc Coordination | Blanket Run Safeguard |
|---|---|---|
| **Pledged vs. Verified Stock** | Pledged items counted immediately | `pledged` & `received` excluded until explicit `verified_items` |
| **Prioritization** | Manual or first-come guesswork | Deterministic urgency tier + bounded age/people/demand scoring |
| **AI vs. Authority** | Unchecked AI auto-allocation | AI is advisory only; deterministic matcher & human approval govern stock |
| **Concurrency** | Race conditions & double-booking | SQLite `BEGIN IMMEDIATE` + conditional `UPDATE`s |
| **Delivery Tracking** | No link between reserve & delivery | `reserved_qty` moves to `distributed_qty` only on `delivered` |

---

## Key Features

- **Public Relief & Donation Portals:** Clean intake forms with synthetic-data notices and backend validation.
- **Coordinator Overview Dashboard:** Live KPIs, urgency breakdown, and category supply-vs-demand comparison backed by `GET /api/inventory`.
- **Partial Physical Verification:** Per-item integer verification supporting partial receipts and zero-quantity exclusions.
- **Explainable Recommendations:** Deterministic matching proposals with `ai_disabled`, `deterministic_fallback`, or `strands_ollama` provenance.
- **Atomic Allocation & Distribution:** Human approval (`approved` / `modified` / `rejected`), `scheduled -> in_transit -> delivered` tracking, and safe pre-delivery cancellation.

---

## End-to-End Workflow

```mermaid
flowchart LR
    A[Relief Request] --> D[Deterministic Matching]
    B[Donation Pledge and Receipt] --> C[Physical Verification]
    C --> D[Deterministic Matching]
    D --> E([Optional AI Advisory])
    D --> F[Human Approval]
    E -.-> F
    F --> G[Atomic Inventory Reservation]
    G --> H[Distribution Dispatch]
    H --> I[Delivery Confirmation]
```

---

## System Architecture

```mermaid
flowchart LR
    U[Public Users & Coordinators] --> FE[React + TypeScript + Vite]
    FE -->|/api/* proxy| API[FastAPI REST API]
    API --> SVC[Business Services]
    SVC --> MATCH[Deterministic Matching Engine]
    SVC --> ORM[SQLAlchemy 2 ORM]
    ORM --> DB[(SQLite: WAL + FK)]
    SVC -.->|AI_ENABLED=true optional| STRANDS[AWS Strands Agents SDK + 4 Read-Only Tools]
    STRANDS -.->|Optional local inference| OLLAMA[Local Ollama qwen2.5:3b]
```

---

## AWS Strands Agents SDK Integration

Blanket Run integrates **AWS Strands Agents SDK (`1.70.0`)** with local **Ollama (`qwen2.5:3b`)** (`AI_ENABLED=false` by default):
- **Four Read-Only `@tool` Functions:** `get_eligible_requests_summary`, `get_available_inventory_summary`, `get_deterministic_matching_proposals`, and `get_outstanding_demand_and_shortages`, all bound to a precomputed `MatchingContext` snapshot exposing selected matching summaries.
- **Deterministic Authority & Fallback:** Deterministic matching remains authoritative for all quantities, lot IDs, and priority rankings. Any timeout, unavailable Ollama instance, or schema mismatch triggers `deterministic_fallback`.
- **Live Strands + Ollama Verification:** A successful live Strands + Ollama execution has been reported by a team member, though the original evidence has not yet been independently reviewed in this documentation.

---

## Inventory Integrity — Core Innovation

The implemented inventory update workflows maintain:

```text
Verified Inventory = Available Inventory + Reserved Inventory + Distributed Inventory
```

In the historical synthetic integration test (`345` units pledged, `310` physically verified, `35` unverified and excluded), the final post-delivery state satisfied:

```text
310 = 309 available + 0 reserved + 1 distributed
```

---

## Application Preview

Actual application screenshots and demo footage will be added before final submission.

---

## Technology Stack

| Layer | Technology |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4 |
| **Backend** | Python 3.11, FastAPI, Uvicorn |
| **Database & ORM** | SQLite (WAL mode, FK enabled), SQLAlchemy 2, Pydantic v2 |
| **AI Advisory (Optional)** | AWS Strands Agents SDK `1.70.0`, Ollama `0.6.5` (`qwen2.5:3b`) |
| **Testing & Lint** | Pytest, ESLint, `tsc -b` |

---

## Verified Engineering Results

- **Latest Frontend Validation (`e7ce827`):** ESLint passed (0 errors, 0 warnings), TypeScript & Vite production build passed, `apiAdapters.test.ts` passed (exit code `0`), and `git diff --check` passed (full-height sticky coordinator sidebar and updated FastAPI/SQLite UI terminology).

> Historical synthetic prototype testing results recorded on `integration/full-stack` (not newly executed after the frontend cleanup):

- **Backend Automated Regression:** 65 tests passed in 16.22s (`pytest` on isolated temporary SQLite databases, `AI_ENABLED=false`).
- **Frontend Verification:** ESLint passed, TypeScript & Vite production build passed, and `apiAdapters.test.ts` passed (exit code `0`).
- **Manual E2E Workflow:** 11/11 core workflow stages verified.
- **Browser Inventory Accuracy:** 6/6 checks passed across Overview, Donations, AI Recommendations, and Distributions.
- **Database & Restart Persistence:** `PRAGMA integrity_check` (`ok`), zero FK violations, and 8/8 restart persistence checks passed.

---

## Getting Started

### Prerequisites
- Python `3.11` and Node.js (`v22+`) with `npm`

### 1. Clone & Backend Setup (Windows PowerShell)
```powershell
git clone https://github.com/vibushini/blanket-run.git
cd blanket-run
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
copy backend\.env.example backend\.env
python -c "from backend.app.db.session import init_db; init_db()"
```
*(On macOS/Linux, create the environment with `python3.11 -m venv .venv`, activate with `source .venv/bin/activate` and use `cp backend/.env.example backend/.env`.)*

Keep `AI_ENABLED=false` in `backend/.env` for deterministic mode.

### 2. Frontend Setup & Run (Separate Terminal)
```powershell
cd frontend
npm.cmd ci
npm.cmd run dev -- --host 127.0.0.1
```

### 3. Start Backend (Separate Terminal, Repository Root)
```powershell
.\.venv\Scripts\Activate.ps1
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

- **Frontend UI:** `http://127.0.0.1:5173`
- **Health Endpoint:** `http://127.0.0.1:8000/api/health`
- **Swagger Docs:** `http://127.0.0.1:8000/docs`

---

## Repository Structure

```text
blanket-run/
├── backend/
│   ├── app/          # FastAPI routers, models, schemas, services, Strands tools & Ollama adapter
│   ├── docs/         # API_CONTRACT.md, COORDINATOR_API_CONTRACT.md, BUSINESS_RULES.md
│   └── tests/        # 65 Pytest regression tests
├── frontend/
│   └── src/          # React pages, coordinator modals, HTTP services & adapters
├── docs/             # ARCHITECTURE.md, TESTING_REPORT.md, DEMO_GUIDE.md, PROJECT_WRITEUP.md
└── README.md
```

## Project Documentation

- [Project Submission Write-up](docs/PROJECT_WRITEUP.md)
- [System Architecture](docs/ARCHITECTURE.md)
- [Testing & Verification Report](docs/TESTING_REPORT.md)
- [Application Demo Guide](docs/DEMO_GUIDE.md)

---

## Current Limitations and Future Scope

- **Limitations:** Local-first hackathon prototype with synthetic data only; no production authentication or RBAC; `AI_ENABLED=false` for verified integration tests; live Strands + Ollama execution has been reported but original evidence review is pending; simultaneous concurrency remains unverified; no AWS cloud deployment; frontend labels group AI-disabled and deterministic-fallback results under deterministic matching and simplify `superseded` recommendations to `rejected`.
- **Future Scope:** Live Strands + Ollama tool-calling verification, coordinator authentication/RBAC, multi-hub geographic routing, and optional cloud deployment.

## Team Contributions

- **Kavin:** Backend architecture, REST APIs, database and inventory services, deterministic matching, Strands and Ollama integration, allocation, distribution, and full-stack integration.
- **Vibushini J R:** Frontend architecture, UI/UX, public forms, coordinator dashboard, inventory and recommendation interfaces, distribution tracking, and frontend integration and testing.

## AI-Assisted Development Disclosure

ChatGPT and Google Antigravity were used for planning, development assistance, debugging, code review, and documentation. Claude was used for demo video production and editing assistance.

## Demo Video

Final video refinement and YouTube upload are pending.

---

<div align="center">

**Blanket Run**

*Every verified resource. Every meaningful delivery.*

Built by **Team KV_sparkz** for **AWS Winter Hacks**

</div>
