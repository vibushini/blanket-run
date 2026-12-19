# Blanket Run — Coordinator API Contract (Frontend Handoff)

> **Status:** Proposed `[Awaiting Frontend Confirmation]`  
> **Scope:** Demo-only, no authentication/RBAC, trusted local environment (`127.0.0.1`) only.

---

## 1. Inventory Overview
- **`GET /api/inventory`** -> `200 OK`
  Returns aggregated physical stock by `item_type` (`verified_qty`, `reserved_qty`, `distributed_qty`, `available_qty`) plus unverified pipeline counts (`pledged_qty`, `received_unverified_qty`).
  - **Movement quantity conventions:** `reserved` (`+qty`), `distributed` (`+qty`), `released` (`-qty`).
- **`GET /api/inventory/lots`** *(P1)* -> `200 OK`
  Returns lot-level verified inventory (`id`, `donation_id`, `item_type`, `condition`, `city`, `locality`, `verified_qty`, `reserved_qty`, `distributed_qty`, `available_qty`).

## 2. Recommendation Generation & Listing
- **`POST /api/recommendations/generate`** -> `200 OK` | `409 Conflict` | `422 Unprocessable Entity`
  - Request body: `{ "request_ids": ["..."] | null, "regenerate": false }` (`extra="forbid"`, max 20 `request_ids`; default batch limit is `AI_MAX_REQUESTS_PER_RUN=10` top-ranked requests).
  - Response: `{ "generated_count": 1, "reused_count": 0, "superseded_count": 0, "source": "ai_disabled" | "deterministic_fallback" | "strands_ollama" | "existing_only" | "mixed", "model_name": null | "qwen2.5:3b", "fallback_reason": "...", "snapshot_at": "...", "recommendations": [...] }`.
  - **Regeneration & Concurrency Policy:** With `regenerate=false`, existing `pending_review` rows are reused without invoking AI. With `regenerate=true`, prior `pending_review` rows are marked `superseded`; reviewed rows (`approved`, `modified`, `rejected`) are always preserved. A SQLite partial unique index (`uq_ai_rec_pending_request`) enforces at most one `pending_review` row per `request_id`.
- **`GET /api/recommendations`** -> `200 OK` (optional `?status=` filter, ordered `created_at DESC, id DESC`)
  - Lists `AiRecommendationRead` records (`id`, `request_id`, `source`, `model_name`, `tools_invoked`, `declared_urgency`, `recommended_urgency`, `priority_score`, `priority_rank`, `match_status`, `proposed_items`, `rationale`, `status`, `snapshot_at`, `created_at`).
  - **Frontend Mapping Note (`origin/feature/frontend`):** Backend `source` (`strands_ollama`, `deterministic_fallback`, `ai_disabled`) maps to frontend `backend_ai` / `deterministic_mock`; `status` (`pending_review`, `approved`, `rejected`) maps to `pending` / `accepted` / `rejected`; `match_status` (`full`, `partial`, `unavailable`) maps to `fully_matched` / `partially_matched` / `no_verified_match`.
  - **Phase 10 Requirement:** Recommendations are advisory proposals only. Phase 10 `approve` must atomically revalidate live `InventoryLot.available_qty` and remaining `outstanding_qty` inside `BEGIN IMMEDIATE`.

## 3. Recommendation Approval & Rejection (Human-in-the-Loop)
- **`POST /api/recommendations/{rec_id}/approve`** -> `200 OK` | `404` | `409 Conflict` | `422 Unprocessable Entity`
  Body: `{ "approved_by": "coordinator", "notes": "", "items_override": [{ "lot_id": "...", "item_type": "blanket", "quantity": 4 }] }` (`items_override` optional).
  Backend atomically reserves stock, creates an `AllocationPlan`, marks the recommendation `approved` (or `modified` when `items_override` is provided), and marks the request `approved`. Returns `409` if stock is insufficient, the recommendation was already processed, or the allocation exceeds remaining unmet demand. Partial allocations may be followed by additional approved allocations.
- **`POST /api/recommendations/{rec_id}/reject`** -> `200 OK` | `404` | `409 Conflict`
  Body: `{ "reviewed_by": "coordinator", "review_notes": "" }`. Marks recommendation `rejected` with zero inventory impact.
  - **Recommendation statuses:** `pending_review`, `approved`, `modified`, `rejected`, `superseded`, `expired`.

## 4. Allocation Plans
- **`GET /api/allocations`** -> `200 OK`
  Lists confirmed `AllocationPlan`s (`id`, `request_id`, `recommendation_id`, `status`, `approved_by`, `items`, `created_at`).
- **`POST /api/allocations/{allocation_id}/cancel`** -> `200 OK` | `404` | `409 Conflict`
  Body: `{ "reason": "Allocation cancelled" }` (optional). Cancels an `approved` allocation that has no active distribution, releases `reserved_qty` back to `available_qty`, restores `Donation.status` from `allocated` to `verified` if stock becomes available, and recalculates `ReliefRequest.status`.

## 5. Distribution Records
- **`POST /api/distributions`** -> `201 Created` | `404` | `409 Conflict`
  Body: `{ "allocation_plan_id": "...", "carrier_label": "...", "handoff_notes": "" }`.
- **`GET /api/distributions`** -> `200 OK`
  Lists distribution runs (`id`, `allocation_plan_id`, `status`, `carrier_label`, `handoff_notes`, `dispatched_at`, `delivered_at`, `created_at`).
- **`PATCH /api/distributions/{dist_id}/status`** -> `200 OK` | `404` | `409 Conflict`
  Body: `{ "status": "in_transit" | "delivered" | "cancelled", "handoff_notes": "" }`.
  `delivered` atomically moves `reserved_qty -> distributed_qty`. Mark the request `completed` only when all requested item quantities have been delivered. Partial delivery must not complete the entire request.

## 6. Proposed Request & Donation Status Transitions
- **`PATCH /api/requests/{request_id}/status`** -> `{ "status": "in_review" | "cancelled" }`
- **`PATCH /api/donations/{donation_id}/status`** -> `{ "status": "received" | "verified" | "cancelled", "verified_items": [...] }`
  (`verified` creates `InventoryLot` records; `pledged` and `received` never count as available stock.)

