# Blanket Run — Testing & Verification Report

> **Note:** Latest frontend validation (`e7ce827` — full-height sticky coordinator sidebar and updated FastAPI/SQLite UI terminology): ESLint passed (0 errors, 0 warnings), TypeScript & Vite production build passed, `apiAdapters.test.ts` passed (exit code 0), and `git diff --check` passed. The backend, E2E, and database results below are historical records on `integration/full-stack` and were not re-executed after the frontend cleanup.

## 1. Automated Regression Summary
- **Backend (`.\.venv\Scripts\python.exe -m pytest backend/tests -q`):** 65 passed in 16.22 seconds (isolated temporary SQLite databases, `AI_ENABLED=false`).
- **Frontend ESLint (`npm.cmd run lint`):** Passed (0 errors, 0 warnings).
- **Frontend TypeScript & Vite Build (`npm.cmd run build`):** Passed (`tsc -b && vite build`, 0 errors).
- **Frontend Adapter Smoke Test (`node --experimental-strip-types src/services/apiAdapters.test.ts`):** Passed (exit code 0).
- **Git Whitespace Check (`git diff --check`):** Passed.

## 2. Manual End-to-End Workflow (11 / 11 Stages Verified)
1. Public relief request submission (`POST /api/requests`).
2. Public donation pledge submission (`POST /api/donations`).
3. Coordinator donation receipt (`PATCH /api/donations/{id}/status` -> `received`).
4. Explicit partial physical verification (`PATCH /api/donations/{id}/status` -> `verified` with `verified_items`).
5. Verified inventory management (`GET /api/inventory`).
6. Deterministic recommendation generation (`POST /api/recommendations/generate`).
7. Recommendation regeneration (`regenerate: true`).
8. Human approval and atomic stock reservation (`POST /api/recommendations/{id}/approve`).
9. Distribution scheduling (`POST /api/distributions`).
10. Distribution dispatch (`PATCH /api/distributions/{id}/status` -> `in_transit`).
11. Delivery and request completion (`PATCH /api/distributions/{id}/status` -> `delivered`).

## 3. Browser Inventory Accuracy (6 / 6 Checks Passed)
During integration, a defect was identified where Coordinator Overview, Donations, and AI Recommendations displayed `345` pledged units instead of `309` available verified units due to client-side `buildInventorySummary()` calls. After updating `dashboardService.ts`, `DonationsPage.tsx`, and `AiRecommendationsPage.tsx` to use `inventoryService.getInventorySummary()`, all 6 browser inventory checks passed:
- Coordinator Overview KPI, Donations inventory KPI, Donations category breakdown, AI Recommendations KPI, AI Resource Shortage Summary, and Distribution Tracking.

Historical synthetic test scenario (`backend/data/integration_test.db`):

| Resource | Originally Pledged | Verified | Distributed | Available |
|---|---:|---:|---:|---:|
| Blanket | 70 | 60 | 1 | 59 |
| Winter coat | 90 | 80 | 0 | 80 |
| Thermal wear | 98 | 90 | 0 | 90 |
| Winter kit | 87 | 80 | 0 | 80 |
| **Total** | **345** | **310** | **1** | **309** |

- **Reserved after delivery:** `0`
- **Conservation:** `310 verified = 309 available + 0 reserved + 1 distributed`

## 4. Database Integrity & Restart Persistence
- `PRAGMA integrity_check`: `ok`; foreign key violations: `none`.
- Table counts in `integration_test.db`: 2 relief requests, 1 donation, 4 inventory lots, 6 inventory movements, 2 recommendations, 1 allocation plan, 1 allocation item, 1 distribution record, 13 audit events.
- **Restart persistence (8 / 8 checks passed):** Health OK, verified `310`, available `309`, reserved `0`, distributed `1`, 1 completed request, 1 cancelled request, distribution status `delivered`.
