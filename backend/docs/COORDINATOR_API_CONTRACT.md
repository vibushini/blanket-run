# Blanket Run — Coordinator API Contract (Frontend Handoff)

> **Status:** Proposed `[Awaiting Frontend Confirmation]`  
> **Scope:** Demo-only, no authentication/RBAC, trusted local environment (`127.0.0.1`) only.

---

## 1. Inventory Overview
- **`GET /api/inventory`** -> `200 OK`
  Returns aggregated physical stock by `item_type` (`verified_qty`, `reserved_qty`, `distributed_qty`, `available_qty`) plus unverified pipeline counts (`pledged_qty`, `received_qty`).
- **`GET /api/inventory/lots`** *(P1)* -> `200 OK`
  Returns lot-level verified inventory (`id`, `donation_id`, `item_type`, `condition`, `city`, `locality`, `verified_qty`, `reserved_qty`, `distributed_qty`, `available_qty`).

## 2. Recommendation Generation & Listing
- **`POST /api/recommendations/generate`** -> `200 OK`
  Triggers on-demand AI (Strands + Ollama) or `deterministic_fallback` recommendation generation for open requests against `available_qty`. Never mutates inventory.
- **`GET /api/recommendations`** -> `200 OK`
  Lists generated `AiRecommendation` records (`id`, `request_id`, `source`, `model_name`, `recommended_urgency`, `priority_score`, `proposed_items`, `rationale`, `status`, `created_at`).

## 3. Recommendation Approval & Rejection (Human-in-the-Loop)
- **`POST /api/recommendations/{rec_id}/approve`** -> `200 OK` | `404` | `409 Conflict`
  Body: `{ "approved_by": "coordinator", "notes": "", "items_override": [...] }` (optional override).
  Backend atomically reserves stock, creates an `AllocationPlan`, and marks the request `approved`. Returns `409` if stock is insufficient, the recommendation was already processed, or the allocation exceeds the remaining unmet requirement. Partial allocations may be followed by additional approved allocations.
- **`POST /api/recommendations/{rec_id}/reject`** -> `200 OK` | `404` | `409 Conflict`
  Body: `{ "reviewed_by": "coordinator", "review_notes": "" }`. Marks recommendation `rejected` with zero inventory impact.

## 4. Allocation Plans
- **`GET /api/allocations`** -> `200 OK`
  Lists confirmed `AllocationPlan`s (`id`, `request_id`, `recommendation_id`, `status`, `approved_by`, `items`, `created_at`).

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

