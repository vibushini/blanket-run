# Blanket Run — Full-Stack Integration Guide

## Architecture
- **Frontend:** React + TypeScript + Vite (`http://127.0.0.1:5173`), proxying `/api/*` to `http://127.0.0.1:8000` via `frontend/vite.config.ts`.
- **Backend:** FastAPI + SQLAlchemy + SQLite (`backend/data/blanket_run.db`), authoritative for all requests, donations, inventory lots, recommendations, allocations, and distributions.
- **AI Mode:** `AI_ENABLED=false` by default (deterministic matching & fallback). Real Strands + Ollama (`qwen2.5:3b`) inference and simultaneous concurrency remain unverified. Authentication/RBAC are outside local demo scope; zero AWS cloud services are used.

## Startup Commands
1. **Backend:**
   ```powershell
   .\.venv\Scripts\Activate.ps1
   python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
   ```
2. **Frontend:**
   ```powershell
   cd frontend
   npm run dev
   ```

## Manual E2E Verification Checklist
1. `GET /api/health` returns `200 OK`.
2. Frontend loads at `http://127.0.0.1:5173` and proxies `/api/*` to backend.
3. Submit public relief request (`POST /api/requests`).
4. Submit public donation (`POST /api/donations`).
5. Verify request appears in Coordinator Requests page.
6. Mark donation `received` (`PATCH /api/donations/{id}/status`).
7. Partially verify donation with `verified_items` (`PATCH /api/donations/{id}/status`).
8. Confirm `GET /api/inventory` shows `verified = available + reserved + distributed`.
9. Generate recommendations (`POST /api/recommendations/generate`).
10. Confirm `source` is `ai_disabled` or `deterministic_fallback` (never falsely `strands_ollama`).
11. Approve recommendation (`POST /api/recommendations/{id}/approve`).
12. Confirm `reserved_qty` increases and `available_qty` decreases.
13. Schedule distribution (`POST /api/distributions`).
14. Dispatch distribution (`PATCH /api/distributions/{id}/status` -> `in_transit`).
15. Deliver distribution (`PATCH /api/distributions/{id}/status` -> `delivered`).
16. Confirm request becomes `completed` only when all requested quantities are delivered.
17. Confirm inventory conservation (`verified = available + reserved + distributed`).
18. Test unscheduled allocation cancellation (`POST /api/allocations/{id}/cancel`).
19. Test distribution cancellation (`PATCH /api/distributions/{id}/status` -> `cancelled`).
20. Verify duplicate submission prevention (disabled buttons during pending mutations).
21. Verify `409 Conflict` handling on stale/duplicate actions.
22. Reload browser and confirm state persists from SQLite.
23. Stop backend and verify frontend shows backend-unavailable error (no silent mock fallback).
24. Restart backend and confirm frontend recovers on refresh.
