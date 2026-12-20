# Blanket Run — Domain Business Rules & Safety Constraints

> **Phase:** Phase 1 — Frontend Contract Analysis & Backend Planning  
> **Branch:** `feature/backend-ai`  
> **Frontend Reference Commit:** `35b86b1e705f8d8729fe03c6fafe6299a959b4f2`  
> **Status:** Planning Document (No runtime implementation in Phase 1)

---

## 1. Relief Request Lifecycle

### 1.1 Valid States `[Verified — Frontend]`
`submitted` | `in_review` | `approved` | `dispatched` | `completed` | `cancelled`

### 1.2 State Transition Rules `[Proposed — Backend]`

```mermaid
stateDiagram-v2
    [*] --> submitted : POST /api/requests
    submitted --> in_review : Coordinator starts review / AI triage
    submitted --> cancelled : Coordinator cancels
    in_review --> approved : Human approves allocation plan
    in_review --> cancelled : Coordinator cancels
    approved --> dispatched : Distribution record dispatched
    approved --> cancelled : Coordinator cancels (releases reserved stock)
    dispatched --> completed : Distribution delivered
    completed --> [*]
    cancelled --> [*]
```

| From | Allowed To | Trigger & Side Effects |
|---|---|---|
| `(new)` | `submitted` | `POST /api/requests` |
| `submitted` | `in_review` | Coordinator begins review or recommendation generated |
| `submitted` | `cancelled` | Coordinator cancels before allocation |
| `in_review` | `approved` | Human coordinator approves an `AllocationPlan` with `> 0` reserved items |
| `in_review` | `cancelled` | Coordinator cancels; any pending `AiRecommendation` for this request is marked `expired` |
| `approved` | `dispatched` | Coordinator creates/dispatches a `DistributionRecord` (`in_transit`) |
| `approved` | `cancelled` | Coordinator cancels prior to dispatch -> **atomically releases** all `reserved_qty` back to `available_qty` |
| `dispatched` | `completed` | Coordinator marks `DistributionRecord` as `delivered` |

**Forbidden Transitions (`409 Conflict`):**
- Terminal states `completed` and `cancelled` cannot transition to any other state.
- `submitted` cannot jump directly to `dispatched` or `completed`.
- `dispatched` cannot be `cancelled` directly via simple status patch once goods are physically in transit (requires explicit reconciliation/adjustment).
- Self-reported `urgency` on `ReliefRequest` must **never** be overwritten during lifecycle transitions `[Verified — Frontend]` & `[Proposed — Backend]`.

### 1.3 Partial Fulfillment & Reservation Accounting `[Proposed — Backend]`
- Because winter inventory may only cover part of a request (e.g., 10 of 20 requested blankets), `relief_request_items` tracks `quantity_requested` and `quantity_allocated` internally without breaking the public `ReliefRequest` TypeScript contract `[Verified — Frontend]`.
- **Arithmetic Invariants Across Requests & Lots:**
  - Per `relief_request_items`: `0 <= quantity_allocated <= quantity_requested`, where `quantity_allocated` equals the sum of `allocation_items.quantity` across all non-cancelled `AllocationPlan`s for that request item. Remaining unmet demand is `quantity_requested - quantity_allocated`.
  - Per `inventory_lots`: `reserved_qty` equals the sum of `allocation_items.quantity` for `AllocationPlan`s in `approved` or `in_progress`; `distributed_qty` equals the sum for `completed` plans; `available_qty = verified_qty - reserved_qty - distributed_qty`.
  - **On Approval:** `inventory_lots.reserved_qty += qty` and `relief_request_items.quantity_allocated += qty` atomically in one transaction.
  - **On Delivery (`delivered`):** `inventory_lots.reserved_qty -= qty` and `inventory_lots.distributed_qty += qty` (`quantity_allocated` stays credited).
  - **On Pre-Dispatch Cancellation:** `inventory_lots.reserved_qty -= qty` (returns to `available_qty`) and `relief_request_items.quantity_allocated -= qty` (reopens unmet demand).
- When a human approves a partial allocation, the request moves to `approved` for that allocation plan (and optionally exposes `fulfillment_summary` as an additive read-only field for coordinator views). Multiple sequential `AllocationPlan`s may fulfill remaining unmet quantities while `quantity_allocated < quantity_requested`.

---

## 2. Donation Lifecycle

### 2.1 Valid States `[Verified — Frontend]`
`pledged` | `received` | `verified` | `allocated` | `cancelled`

### 2.2 State Transition Rules `[Proposed — Backend]`

```mermaid
stateDiagram-v2
    [*] --> pledged : POST /api/donations
    pledged --> received : Physical drop-off / pickup received at hub
    pledged --> cancelled : Donor/coordinator cancels pledge
    received --> verified : Coordinator inspects & confirms quantities -> Creates InventoryLot
    received --> cancelled : Rejected/unusable items on inspection
    verified --> allocated : Automatically derived ONLY when 100% of verified stock is reserved/distributed
    verified --> cancelled : Only if reserved_qty == 0 and distributed_qty == 0
    allocated --> [*]
    cancelled --> [*]
```

| From | Allowed To | Trigger & Side Effects |
|---|---|---|
| `(new)` | `pledged` | `POST /api/donations` — **zero** impact on `inventory_lots` `[Verified — Frontend]` |
| `pledged` | `received` | Coordinator confirms physical receipt; still **not** allocatable inventory |
| `pledged` | `cancelled` | Pledge withdrawn/expired prior to receipt |
| `received` | `verified` | Coordinator verifies condition & counts -> creates `InventoryLot` (`verified_qty = quantity_verified`, `reserved_qty = 0`, `distributed_qty = 0`) and `verified_intake` movement |
| `received` | `cancelled` | Items damaged/unusable during inspection; no inventory lot created |
| `verified` | `allocated` | **Automatic invariant:** Only when `sum(reserved_qty + distributed_qty) == sum(verified_qty)` across all lots of that donation |
| `verified` | `cancelled` | Allowed **only** if `reserved_qty == 0` and `distributed_qty == 0` across all lots of that donation |

**Partial Allocation Protection `[Proposed — Backend]`:**
- A `verified` donation must **not** be marked `allocated` when only a subset of its items (e.g., 5 of 20 coats) has been reserved or distributed.
- Partial consumption is tracked per `InventoryLot` (`verified_qty`, `reserved_qty`, `distributed_qty`). The donation remains `verified` until all of its verified units are reserved or distributed (`available_qty == 0` across all its lots), at which point its status advances to `allocated`.

---

## 3. Inventory Lifecycle & Stock Accounting `[Proposed — Backend]`

### 3.1 Six Distinct Quantity Concepts
The system strictly separates:
1. **Pledged Quantity:** Sum of `quantity_pledged` on donations in status `pledged`. (Informational pipeline only; never allocatable.)
2. **Received Quantity:** Sum of `quantity_pledged` on donations in status `received`. (Awaiting inspection; never allocatable.)
3. **Verified Quantity (`verified_qty`):** Physical items confirmed by a coordinator on `InventoryLot`s.
4. **Reserved Quantity (`reserved_qty`):** Verified stock locked by human-approved `AllocationPlan`s awaiting dispatch.
5. **Distributed Quantity (`distributed_qty`):** Stock physically handed off/delivered via completed `DistributionRecord`s.
6. **Available Quantity (`available_qty`):** `verified_qty - reserved_qty - distributed_qty`. **Only this quantity is eligible for allocation.**

### 3.2 Hard Inventory Invariants
- `verified_qty >= 0`, `reserved_qty >= 0`, `distributed_qty >= 0`
- `reserved_qty + distributed_qty <= verified_qty` (enforced both in service logic and SQLite `CHECK` constraint)
- `available_qty >= 0` always
- **No negative inventory:** Any operation that would make `available_qty < 0` fails with `409 Conflict` and rolls back.
- **No double allocation:** Approvals execute inside `BEGIN IMMEDIATE` transactions with atomic conditional `UPDATE`s.
- **No allocation from unverified donations:** Allocation queries read exclusively from `inventory_lots`.

---

## 4. Human-in-the-Loop Approval Rules `[Proposed — Backend]`

### 4.1 Backend-Enforced Human Authority & AI Prohibitions
Human approval is **enforced by backend business logic and database transactions—never merely by frontend UI controls.** AI-generated recommendations never directly mutate inventory. AI agents and deterministic recommenders are strictly prohibited from:
- Marking donations `received` or `verified`.
- Approving `AllocationPlan`s.
- Reserving or adjusting physical `InventoryLot` quantities.
- Dispatching `DistributionRecord`s or marking deliveries `completed`.
- Overwriting requester-reported `urgency`.

### 4.2 Approval Workflow
1. AI (or deterministic fallback) creates an `AiRecommendation` with `status = "pending_review"`.
2. A human coordinator reviews the rationale, source (`strands_ollama` vs `deterministic_fallback`), and proposed `(lot_id, item_type, quantity)` lines.
3. Coordinator either:
   - **Approves (with or without quantity edits):** Backend re-validates all constraints against live DB state inside a transaction, creates `AllocationPlan` + `AllocationItem`s, increments `inventory_lots.reserved_qty`, logs `reserved` `InventoryMovement`s, updates `relief_request_items.quantity_allocated`, updates `relief_requests.status = 'approved'`, marks recommendation `approved` (or `modified`), and updates donation status to `allocated` if lot `available_qty` hits `0`.
   - **Rejects:** Marks recommendation `rejected` with optional `review_notes`; zero inventory impact.
4. **Concurrency Conflict:** If another coordinator approved conflicting stock first, approval returns `409 Conflict` and rolls back without partial reservation.

---

## 5. Distribution Rules `[Proposed — Backend]`

- A `DistributionRecord` can only be created for an `AllocationPlan` with status `approved` that does not already have an active (non-cancelled) distribution (**prevents duplicate distribution**).
- **Dispatch (`scheduled -> in_transit`):** Sets `dispatched_at`, updates `AllocationPlan.status = 'in_progress'` and `ReliefRequest.status = 'dispatched'`.
- **Delivery (`in_transit -> delivered`):** Atomically decrements `inventory_lots.reserved_qty` by allocated `quantity` and increments `inventory_lots.distributed_qty` by the same `quantity` (so `reserved + distributed` remains constant and `<= verified_qty`), logs a `distributed` `InventoryMovement`, marks `AllocationPlan.status = 'completed'`, and marks `ReliefRequest.status = 'completed'`.
- **Cancelled Distribution (before delivery):** Releases `reserved_qty` back to `available_qty` if allocation is also cancelled, or resets distribution scheduling if re-queued.

---

## 6. Auditability `[Proposed — Backend]`

Every operationally significant event appends an immutable `AuditEvent` row recording:
- `entity_type` (`relief_request`, `donation`, `inventory_lot`, `ai_recommendation`, `allocation_plan`, `distribution_record`)
- `entity_id`
- `action` (`created`, `status_changed`, `verified`, `recommendation_generated`, `approved`, `rejected`, `dispatched`, `delivered`, `cancelled`)
- `actor` (`public_form`, `coordinator`, `strands_agent`, `deterministic_fallback`, `system`)
- `details_json` (IDs, status delta, counts — **no raw PII or untrusted `notes` dumps**)
- `created_at` (UTC ISO 8601)

---

## 7. Privacy, Safety & Responsible AI Rules `[Verified — Frontend]` & `[Proposed — Backend]`

1. **Non-Emergency Prototype Disclaimer:** Blanket Run is a hackathon demonstration, **not** an emergency response or 911 dispatch service `[Verified — Frontend]` (`HowItWorksPage.tsx`, `URGENCY_LEVEL_OPTIONS`).
2. **Synthetic Data Only:** Forms instruct users to submit fictional labels and broad city/locality only—never real names, street addresses, GPS coordinates, phone numbers, emails, IDs, or financial info `[Verified — Frontend]`.
3. **Log Redaction:** Backend logs must never print raw `requester_name`, `donor_name`, or `notes` fields `[Proposed — Backend]`.
4. **Untrusted Input Isolation:** User-submitted `notes` and names are untrusted strings. When passed to the Strands/Ollama model, they are length-bounded (`<= 500` chars), stripped of control characters, and explicitly framed as untrusted data—never executable instructions `[Proposed — Backend]`.
5. **Clear Provenance Labels:** API responses and audit records must clearly distinguish requester self-reported `urgency`, AI `ai_assessment`/`AiRecommendation` (`strands_ollama` vs `deterministic_fallback`), and human-confirmed `AllocationPlan`s. **Deterministic fallback output is not proof of successful AWS Strands or Ollama integration**; live LLM/tool integration must be verified separately.
6. **Coordinator Authorization Boundary (Demo-Only Local Scope) `[Proposed — Backend]`:** Authentication and RBAC are deferred for the hackathon MVP. Coordinator endpoints (`PATCH` status transitions, `POST /api/recommendations/generate`, `approve`/`reject`, `/api/distributions`) are explicitly **demo-only** and restricted to a **trusted local environment** (`127.0.0.1`, localhost CORS, synthetic data only). Proper coordinator authentication and authorization are required before any non-local deployment.
