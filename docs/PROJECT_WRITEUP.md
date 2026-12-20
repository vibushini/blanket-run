# Blanket Run - Project Submission Write-up

## 1. Project Title and Team Details

- **Project Name:** Blanket Run
- **Hackathon:** AWS Winter Hacks
- **Team Name:** KV_sparkz
- **Team Members:** Kavin and Vibushini J R
- **Repository:** `https://github.com/vibushini/blanket-run` (currently private)

---

## 2. Problem Statement

During severe winter cold waves, community shelters, families, and relief hubs submit urgent requests for essential warmth items such as blankets, winter coats, thermal wear, and winter kits. Simultaneously, individual donors and organizations pledge supplies. In ad-hoc coordination workflows, two critical failure modes frequently occur:

1. **Unverified Pledges Treated as Available Stock:** Pledged donations are counted before they physically arrive or pass inspection, leading to promised allocations that cannot be fulfilled.
2. **Double-Counting and Over-Allocation:** Multiple coordinators or automated tools attempt to assign the same limited inventory to competing requests without atomic reservation or clear audit trails.

---

## 3. Proposed Solution

**Blanket Run** is a local-first winter relief coordination prototype that combines a React + TypeScript frontend with a FastAPI + SQLAlchemy + SQLite backend. It enforces strict separation between pledged, received-unverified, verified, reserved, and distributed inventory, pairs a deterministic resource matching engine with human-in-the-loop approval, and integrates an optional, read-only AWS Strands Agents SDK + local Ollama (`qwen2.5:3b`) advisor.

---

## 4. Key Features

- **Structured Public Intake:** Separate forms for relief requests (`POST /api/requests`) and donation pledges (`POST /api/donations`) with strict Pydantic validation.
- **Explicit Physical Verification:** Coordinators mark pledges `received` and then `verified` with explicit per-item `verified_items` quantities (`PATCH /api/donations/{id}/status`), creating authoritative `InventoryLot` records.
- **Deterministic Resource Matching:** Prioritizes `submitted`, `in_review`, `approved`, and `dispatched` requests by urgency tier (`critical > high > medium > low`), people count, request age, and outstanding demand, preferring `same_locality` > `same_city` > `nonlocal` stock via case-insensitive string matching.
- **Human-in-the-Loop Approval:** Coordinators review recommendations and approve (`POST /api/recommendations/{id}/approve`, with optional `items_override`) or reject (`POST /api/recommendations/{id}/reject`) proposals before any stock is reserved.
- **Full Distribution Lifecycle:** Supports scheduling (`POST /api/distributions`), dispatch (`in_transit`), delivery (`delivered`), and pre-delivery cancellation (`cancelled` or `POST /api/allocations/{id}/cancel`), with automatic `AuditEvent` logging.

---

## 5. AWS Strands Agents SDK Integration

Blanket Run implements an optional agentic advisory layer using **AWS Strands Agents SDK (`1.70.0`)** and the local **Ollama (`qwen2.5:3b`)** model (`AI_ENABLED=false` by default). The agent is bound to four strictly read-only `@tool` functions over a precomputed `MatchingContext` snapshot:
- `get_eligible_requests_summary`
- `get_available_inventory_summary`
- `get_deterministic_matching_proposals`
- `get_outstanding_demand_and_shortages`

These read-only tools expose selected matching summaries and enforce a configured per-run tool-call budget (`ToolBudgetExceededError`). They do not directly mutate database state. Deterministic matching remains authoritative for all proposed quantities, lot IDs, and priority rankings, and the system automatically falls back to deterministic recommendations when AI is disabled, unavailable, or times out.

> **Verification Status:** A successful live Strands + Ollama execution has been reported by a team member, though the original evidence has not yet been independently reviewed in this documentation.

---

## 6. Technical Architecture and Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8 (with `/api` proxy to `http://127.0.0.1:8000`), Tailwind CSS 4, Lucide Icons.
- **Backend:** Python 3.11, FastAPI, SQLAlchemy 2, SQLite (WAL mode, foreign keys enabled, 5000 ms busy timeout), Pydantic v2.
- **AI / Agentic Layer (Optional):** AWS Strands Agents SDK (`1.70.0`), Ollama Python client (`0.6.5`), `qwen2.5:3b`.

---

## 7. End-to-End Application Workflow

1. **Intake:** Requesters submit relief requests and donors submit pledges; pledged items have zero impact on available stock.
2. **Receipt & Verification:** Coordinators mark donations `received` and enter actual physical `verified_items` quantities, creating `InventoryLot` records.
3. **Recommendation Generation:** `POST /api/recommendations/generate` runs deterministic matching with an in-memory stock budget and persists `pending_review` recommendations (`ai_disabled`, `deterministic_fallback`, or `strands_ollama`).
4. **Human Approval:** Coordinator approval executes a `BEGIN IMMEDIATE` SQLite transaction, revalidates live `available_qty` and remaining `outstanding_qty`, reserves stock, and creates an `AllocationPlan`.
5. **Distribution & Completion:** Coordinators schedule, dispatch (`in_transit`), and deliver (`delivered`) distributions. Delivery moves `reserved_qty` to `distributed_qty` and marks the request `completed` only when 100% of requested quantities are delivered.

---

## 8. Technical Innovation and Inventory Safety

Blanket Run maintains the inventory conservation invariant through its implemented inventory update workflows:

`Verified Inventory = Available Inventory + Reserved Inventory + Distributed Inventory`

By separating deterministic resource allocation from AI advisory reasoning, the backend validates proposed quantities and lot IDs, rechecks live stock during approval, and requires human approval before reservation. These safeguards are designed to prevent over-allocation and unauthorized stock mutations.

---

## 9. Verified Testing Results

The following historical synthetic prototype testing results were recorded on `integration/full-stack` (not newly executed during this documentation task):

- **Backend Automated Regression:** 65 tests passed in 16.22 seconds (`pytest` on isolated temporary SQLite databases, `AI_ENABLED=false`).
- **Frontend Verification:** ESLint passed, TypeScript compilation and Vite production build passed, and `apiAdapters.test.ts` passed (exit code 0).
- **Manual End-to-End Workflow:** 11 of 11 core workflow stages verified (request submission through delivery and request completion).
- **Browser Inventory Accuracy:** 6 of 6 checks passed across Coordinator Overview, Donations, AI Recommendations, and Distribution Tracking.
- **Database & Restart Persistence:** `PRAGMA integrity_check` (`ok`), zero foreign-key violations, and 8 of 8 restart persistence checks passed.

In the historical synthetic inventory test (`345` units originally pledged, `310` physically verified, `35` unverified and excluded), final post-delivery state satisfied `310 = 309 available + 0 reserved + 1 distributed`.

---

## 10. Potential Social Impact

By preventing phantom inventory from pledged-only donations and enforcing atomic reservation with human oversight, Blanket Run demonstrates how local relief hubs can coordinate scarce winter supplies transparently, reduce fulfillment errors, and maintain clear auditability.

---

## 11. Current Limitations and Future Scope

- **Current Limitations:** Local-first hackathon prototype with synthetic data only; no production authentication or RBAC; `AI_ENABLED=false` for verified integration tests; live Strands + Ollama execution has been reported but original evidence review is pending; simultaneous multi-user concurrency remains unverified; no AWS cloud deployment; frontend labels group AI-disabled and deterministic-fallback results under deterministic matching and simplify `superseded` recommendations to `rejected`.
- **Future Scope:** Live Strands + Ollama tool-calling verification, coordinator authentication/RBAC, multi-hub geographic distance routing, and optional cloud deployment (e.g., Amazon Bedrock) if required.

---

## 12. Team Contributions

- **Kavin:** Backend architecture and REST APIs, database and inventory management, deterministic resource matching, Strands and Ollama integration, allocation and distribution services, and full-stack integration and technical verification.
- **Vibushini J R:** Frontend architecture and UI/UX, public request and donation forms, coordinator dashboard, inventory and recommendation interfaces, distribution tracking interfaces, and frontend integration and testing.

---

## 13. AI-Assisted Development Disclosure

ChatGPT and Google Antigravity were used for planning, development assistance, debugging, code review, and documentation. Claude was used for demo video production and editing assistance.

---

## 14. Conclusion

Blanket Run delivers a verified, local-first winter relief coordination prototype with strict inventory conservation, deterministic prioritization, and human-in-the-loop approval, alongside an implemented optional AWS Strands Agents SDK + Ollama advisory layer.

---

## 15. Repository and Demo Video Links

- **GitHub Repository:** `https://github.com/vibushini/blanket-run` *(currently private)*
- **Demo Video:** Final video refinement and YouTube upload are pending.
