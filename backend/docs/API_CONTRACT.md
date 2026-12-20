# Blanket Run — API Contract Specification

> **Phase:** Phase 1 — Frontend Contract Analysis & Backend Planning  
> **Branch:** `feature/backend-ai`  
> **Frontend Reference Branch:** `origin/feature/frontend`  
> **Frontend Reference Commit:** `35b86b1e705f8d8729fe03c6fafe6299a959b4f2`  
> **Status:** Planning Document (No runtime implementation in Phase 1)

---

## 1. Purpose & Contract Provenance

This document defines the HTTP/JSON API contract for the **Blanket Run** backend (`FastAPI` + `Pydantic`). Throughout this specification, every detail is explicitly labeled to distinguish verified frontend facts from proposed backend design decisions:

- **`[Verified — Frontend]`**: Directly observed in `origin/feature/frontend` at commit `35b86b1e705f8d8729fe03c6fafe6299a959b4f2`.
- **`[Proposed — Backend]`**: Proposed backend behavior, constraint, or endpoint beyond what the current frontend implements.

### Inspected Frontend Contract Sources `[Verified — Frontend]`

| File | Contract Role |
|---|---|
| `frontend/src/types/relief.ts` | Relief request enums, payload, AI assessment, and entity interfaces |
| `frontend/src/types/donation.ts` | Donation enums, payload, and entity interfaces |
| `frontend/src/services/reliefService.ts` | `ReliefService` interface (`POST /api/requests`, `GET /api/requests`) and localStorage mock |
| `frontend/src/services/donationService.ts` | `DonationService` interface (`POST /api/donations`, `GET /api/donations`) and localStorage mock |
| `frontend/src/utils/reliefValidation.ts` | Client-side validation rules and payload assembly for relief requests |
| `frontend/src/utils/donationValidation.ts` | Client-side validation rules and payload assembly for donation pledges |
| `frontend/src/components/relief/ReliefRequestForm.tsx` | Form UX, error display (`error.message`), and confirmation summary |
| `frontend/src/components/donation/DonationForm.tsx` | Form UX, error display (`error.message`), and confirmation summary |
| `frontend/vite.config.ts` | Vite configuration (currently no `/api` proxy configured) |

---

## 2. General API Conventions `[Proposed — Backend]`

- **Base Path:** `/api` (matching provisional service comments in `reliefService.ts` and `donationService.ts`).
- **Content-Type:** `application/json; charset=utf-8` for all request and response bodies.
- **Field Naming:** Strict `snake_case` matching existing TypeScript contracts `[Verified — Frontend]`.
- **Identifiers:** Server-generated UUID v4 strings (e.g., `"550e8400-e29b-41d4-a716-446655440000"`) `[Proposed — Backend]`. (Note: current frontend mock uses `demo-<8-hex>` for requests and `crypto.randomUUID()` for donations; both are plain `string` in the TypeScript contracts `[Verified — Frontend]`.)
- **Timestamps:** Server-generated UTC ISO 8601 strings with `Z` suffix (e.g., `"2026-12-18T12:30:00Z"`) `[Proposed — Backend]`.
- **Record Ordering:** List endpoints (`GET /api/requests`, `GET /api/donations`) return arrays ordered newest-first (`created_at DESC`) to match the frontend mock behavior `[Verified — Frontend]` (`[newRecord, ...existing]`).
- **Unknown Fields:** Reject unknown JSON fields (`extra="forbid"` in Pydantic schemas) to catch contract drift early `[Proposed — Backend]`.
- **Error Format:** Use FastAPI standard error responses (`{"detail": ...}`) `[Proposed — Backend]`.
- **Local Integration Transport:** Recommend a Vite `/api` dev proxy in `frontend/vite.config.ts` targeting `http://127.0.0.1:8000` `[Proposed — Backend, awaiting frontend developer approval]`.
- **Coordinator Authorization (Demo-Only):** Authentication and RBAC are deferred for the hackathon MVP, aligned with `CoordinatorLayout.tsx` (`Dev Navigation • No Auth`) `[Verified — Frontend]`. All coordinator endpoints are explicitly **demo-only** and restricted to a **trusted local environment** (`127.0.0.1`, localhost-only CORS, synthetic data only). Coordinator authentication must be implemented before any non-local deployment `[Proposed — Backend]`.

---

## 3. Shared & Domain Enums `[Verified — Frontend]`

All enum values below are exact string literals verified in `frontend/src/types/relief.ts` and `frontend/src/types/donation.ts`.

### 3.1 `ResourceItemType`
Used in both relief request items and donation items:
- `"blanket"`
- `"winter_coat"`
- `"thermal_wear"`
- `"winter_kit"`

### 3.2 `RequesterType`
- `"individual"`
- `"family"`
- `"shelter"`
- `"community_organization"`

### 3.3 `UrgencyLevel`
- `"low"`
- `"medium"`
- `"high"`
- `"critical"`

### 3.4 `RequestStatus`
- `"submitted"` *(default on creation)*
- `"in_review"`
- `"approved"`
- `"dispatched"`
- `"completed"`
- `"cancelled"`

### 3.5 `DonorType`
- `"individual"`
- `"organization"`
- `"business"`
- `"community_group"`

### 3.6 `ResourceCondition`
- `"new"`
- `"gently_used"`

### 3.7 `DonationAvailability`
- `"available_now"`
- `"within_3_days"`
- `"within_7_days"`

### 3.8 `HandoverPreference`
- `"drop_off"`
- `"pickup_requested"`
- `"flexible"`

### 3.9 `DonationStatus`
- `"pledged"` *(default on creation; unverified offer, never auto-added to inventory)*
- `"received"`
- `"verified"`
- `"allocated"`
- `"cancelled"`

### 3.10 Proposed Operational Enums `[Proposed — Backend]`
Not yet defined in frontend types (coordinator pages are currently `PageScaffold` placeholders):
- **`RecommendationStatus`:** `"pending_review" | "approved" | "modified" | "rejected" | "expired"`
- **`AllocationStatus`:** `"approved" | "in_progress" | "completed" | "cancelled"`
- **`DistributionStatus`:** `"scheduled" | "in_transit" | "delivered" | "cancelled"`
- **`InventoryMovementType`:** `"verified_intake" | "reserved" | "released" | "distributed" | "adjustment"`

---

## 4. P0 Core Endpoints (Frontend-Aligned)

### 4.1 Health Check `[Proposed — Backend]`

#### `GET /api/health`
Verifies backend process availability, SQLite connectivity, and Ollama reachability (non-blocking).

**Response `200 OK`:**
```json
{
  "status": "ok",
  "service": "blanket-run-backend",
  "database": "connected",
  "ollama_available": false,
  "timestamp": "2026-12-18T12:30:00Z"
}
```

---

### 4.2 Relief Requests (`POST /api/requests`, `GET /api/requests`)

#### `POST /api/requests`
Creates a new synthetic winter relief request with server-generated `id`, `created_at`, and initial `status = "submitted"`.

**Request Body (`CreateReliefRequestPayload` `[Verified — Frontend]`):**
```json
{
  "requester_name": "Demo Community Warming Hub",
  "requester_type": "shelter",
  "city": "Demo City",
  "locality": "North Market District",
  "people_count": 24,
  "items": [
    { "item_type": "blanket", "quantity": 30 },
    { "item_type": "winter_kit", "quantity": 12 }
  ],
  "urgency": "high",
  "notes": "Overnight shelter capacity increased due to cold snap."
}
```

**Response `201 Created` (`ReliefRequest` `[Verified — Frontend]`):**
```json
{
  "id": "8f14e45f-ea3b-4c7e-9b2a-1d2c3e4f5a6b",
  "created_at": "2026-12-18T12:30:00Z",
  "status": "submitted",
  "requester_name": "Demo Community Warming Hub",
  "requester_type": "shelter",
  "city": "Demo City",
  "locality": "North Market District",
  "people_count": 24,
  "items": [
    { "item_type": "blanket", "quantity": 30 },
    { "item_type": "winter_kit", "quantity": 12 }
  ],
  "urgency": "high",
  "notes": "Overnight shelter capacity increased due to cold snap."
}
```

> **Important Contract Note (`ai_assessment` & `urgency`):**
> - `urgency` is always the requester's original self-reported value and must **never** be silently overwritten by AI assessment `[Verified — Frontend]` & `[Proposed — Backend]`.
> - **`ai_assessment` serialization:** `ai_assessment` is optional (`ProvisionalAiAssessment?: { assessed_urgency?: UrgencyLevel; rationale?: string; assessed_at?: string }`) `[Verified — Frontend]`. **Backend recommendation `[Proposed — Backend, awaiting frontend confirmation]`:** Omit `ai_assessment` from `ReliefRequest` JSON responses when no assessment exists (e.g., `response_model_exclude_none=True`); do **not** return `"ai_assessment": null`. This aligns cleanly with TypeScript optional property checks (`undefined` when absent).
> - `notes` must always serialize as a `string` (e.g., `""` when empty), **never `null`**, because `reliefService.ts` checks `typeof candidate.notes === 'string'` `[Verified — Frontend]`.

#### `GET /api/requests`
Retrieves relief requests ordered by `created_at DESC`.

**Optional Query Parameters `[Proposed — Backend]`:**
- `status` (`RequestStatus`)
- `urgency` (`UrgencyLevel`)
- `city` (case-insensitive exact or substring filter)

**Response `200 OK`:**
JSON array of `ReliefRequest` objects (`ReliefRequest[]`), matching `getReliefRequests(): Promise<ReliefRequest[]>` `[Verified — Frontend]`. (Note: do **not** wrap in `{ items: [...] }` unless the frontend service explicitly unwraps it; returning a bare array matches the existing contract directly.)

#### `GET /api/requests/{request_id}` `[Proposed — Backend]`
Returns a single `ReliefRequest` (`200 OK`) or `404 Not Found` if missing.

#### `PATCH /api/requests/{request_id}/status` `[Proposed — Backend]`
Transitions request status (e.g., `submitted -> in_review`, or `-> cancelled`) by a coordinator. Returns `200 OK`, `404 Not Found`, or `409 Conflict` on invalid transition.

---

### 4.3 Donations (`POST /api/donations`, `GET /api/donations`)

#### `POST /api/donations`
Records a new synthetic winter resource donation pledge with server-generated `id`, `created_at`, and initial `status = "pledged"`.

> **Critical Domain Rule:** A `pledged` donation is an unverified offer of support and **never** automatically creates available physical inventory `[Verified — Frontend]` (`donation.ts` doc comment) & `[Proposed — Backend]`.

**Request Body (`CreateDonationPayload` `[Verified — Frontend]`):**
```json
{
  "donor_name": "Demo Neighborhood Coat Drive",
  "donor_type": "community_group",
  "city": "Demo City",
  "locality": "Central East District",
  "items": [
    { "item_type": "winter_coat", "quantity": 15 },
    { "item_type": "blanket", "quantity": 20 }
  ],
  "condition": "gently_used",
  "availability": "within_3_days",
  "handover_preference": "drop_off",
  "notes": "Adult coat size range M-XL, boxed and clean."
}
```

**Response `201 Created` (`Donation` `[Verified — Frontend]`):**
```json
{
  "id": "b3c9d8e7-1234-4abc-9def-0123456789ab",
  "created_at": "2026-12-18T12:35:00Z",
  "status": "pledged",
  "donor_name": "Demo Neighborhood Coat Drive",
  "donor_type": "community_group",
  "city": "Demo City",
  "locality": "Central East District",
  "items": [
    { "item_type": "winter_coat", "quantity": 15 },
    { "item_type": "blanket", "quantity": 20 }
  ],
  "condition": "gently_used",
  "availability": "within_3_days",
  "handover_preference": "drop_off",
  "notes": "Adult coat size range M-XL, boxed and clean."
}
```

#### `GET /api/donations`
Retrieves donations ordered by `created_at DESC`.

**Optional Query Parameters `[Proposed — Backend]`:**
- `status` (`DonationStatus`)
- `condition` (`ResourceCondition`)
- `city`

**Response `200 OK`:**
JSON array of `Donation` objects (`Donation[]`), matching `getDonations(): Promise<Donation[]>` `[Verified — Frontend]`.

#### `GET /api/donations/{donation_id}` `[Proposed — Backend]`
Returns a single `Donation` (`200 OK`) or `404 Not Found`.

#### `PATCH /api/donations/{donation_id}/status` `[Proposed — Backend]`
Coordinator workflow endpoints/actions to transition a donation through `pledged -> received -> verified` (which creates verified inventory lots) or `-> cancelled`. Returns `409 Conflict` for illegal transitions (e.g., `pledged -> allocated`, or cancelling after items are reserved/allocated).

---

## 5. Proposed Coordinator, Inventory, AI & Distribution Endpoints `[Proposed — Backend]`

The coordinator frontend pages (`CoordinatorOverviewPage.tsx`, `RequestsPage.tsx`, `DonationsPage.tsx`, `AiRecommendationsPage.tsx`, `DistributionsPage.tsx`) are currently `PageScaffold` placeholders `[Verified — Frontend]`. The endpoints below are proposed as **demo-only (no auth, trusted local environment only)** for coordinator workflows and should be aligned early with Vibushini so coordinator UI views can be built in parallel `[Proposed — Backend, awaiting frontend confirmation]`.

| Endpoint | Method | Purpose | Priority |
|---|---|---|---|
| `/api/inventory` | `GET` | Aggregated physical inventory by `item_type` and `condition` (`verified`, `reserved`, `available`, `distributed`), plus pledged/received pipeline counts | P0 |
| `/api/inventory/lots` | `GET` | Lot-level view tied to verified donations | P1 |
| `/api/recommendations/generate` | `POST` | Trigger Strands/Ollama (or deterministic fallback) allocation recommendation run for pending requests against available inventory | P0 |
| `/api/recommendations` | `GET` | List generated AI recommendation runs/items with rationale, confidence/source (`llm` vs `deterministic_fallback`), and status | P0 |
| `/api/recommendations/{rec_id}/approve` | `POST` | Coordinator human-in-the-loop approval (with optional quantity overrides) -> atomically creates AllocationPlan & reserves stock | P0 |
| `/api/recommendations/{rec_id}/reject` | `POST` | Coordinator dismisses recommendation with optional reason | P0 |
| `/api/allocations` | `GET` | List confirmed allocation plans | P0 |
| `/api/distributions` | `POST` | Create a distribution run from an approved allocation (`approved -> dispatched`) | P0 |
| `/api/distributions` | `GET` | List distribution runs and milestones | P0 |
| `/api/distributions/{dist_id}/status` | `PATCH` | Update distribution status (`scheduled -> in_transit -> delivered`), completing allocation & request | P0 |
| `/api/overview/summary` | `GET` | Aggregated KPI counts for `CoordinatorOverviewPage` | P1 |
| `/api/audit-events` | `GET` | Chronological audit log of state changes, approvals, and AI runs | P1 |

---

## 6. Validation Rules & Frontend/Backend Comparison

### 6.1 Relief Request Validation Matrix

| Field | Frontend Rule `[Verified — Frontend]` | Proposed Backend Rule `[Proposed — Backend]` | Notes / Mismatch Risk |
|---|---|---|---|
| `requester_name` | Required after `.trim()`; non-empty string | Required, stripped, `min_length=1`, `max_length=120` `[Awaiting frontend confirmation]` | Frontend has no max length; `120` is proposed for synthetic names |
| `requester_type` | Required; enum `RequesterType` | Required; enum `RequesterType` | Exact match |
| `city` | Required after `.trim()`; non-empty string | Required, stripped, `min_length=1`, `max_length=80` `[Awaiting frontend confirmation]` | Frontend has no max length |
| `locality` | Required after `.trim()`; non-empty string | Required, stripped, `min_length=1`, `max_length=80` `[Awaiting frontend confirmation]` | Frontend has no max length |
| `people_count` | Required; regex `/^\d+$/`, safe integer `>= 1` | Required `StrictInt`/`int` (reject booleans/floats), `ge=1`, `le=10000` `[Awaiting frontend confirmation]` | Frontend has no upper bound; cap `10000` prevents overflow/abuse |
| `items` | Non-empty array; UI prevents duplicate `item_type` | `min_length=1`, `max_length=4`; reject duplicate `item_type` entries | Duplicate `item_type` cannot occur via UI checkboxes, but direct API callers could send duplicates -> reject with `422` |
| `items[].item_type` | Enum `ResourceItemType` | Enum `ResourceItemType` | Exact match |
| `items[].quantity` | Safe integer `>= 1` | `int` (non-bool), `ge=1`, `le=100000` `[Awaiting frontend confirmation]` | Frontend has no upper bound |
| `urgency` | Required; enum `UrgencyLevel` | Required; enum `UrgencyLevel` | Exact match |
| `notes` | Optional; trimmed; `length <= 500`; always string | Optional `str = ""` (accept omitted or `""`, coerce `None`? No: keep string, reject or convert `""`); stripped; `max_length=500` | Frontend always sends `notes: ""` when blank; backend should default `notes: str = ""` |
| `acknowledgedPrototype` | Required boolean `true` in UI form only | **Not present in API payload** | Must NOT be required by backend |

### 6.2 Donation Validation Matrix

| Field | Frontend Rule `[Verified — Frontend]` | Proposed Backend Rule `[Proposed — Backend]` | Notes / Mismatch Risk |
|---|---|---|---|
| `donor_name` | Required after `.trim()` | Required, stripped, `min_length=1`, `max_length=120` `[Awaiting frontend confirmation]` | Frontend has no max length |
| `donor_type` | Required; enum `DonorType` | Required; enum `DonorType` | Exact match |
| `city` | Required after `.trim()` | Required, stripped, `min_length=1`, `max_length=80` `[Awaiting frontend confirmation]` | Frontend has no max length |
| `locality` | Required after `.trim()` | Required, stripped, `min_length=1`, `max_length=80` `[Awaiting frontend confirmation]` | Frontend has no max length |
| `items` | Non-empty array; UI prevents duplicate `item_type` | `min_length=1`, `max_length=4`; reject duplicate `item_type` entries | Reject duplicates with `422` |
| `items[].item_type` | Enum `ResourceItemType` | Enum `ResourceItemType` | Exact match |
| `items[].quantity` | Safe integer `>= 1` | `int` (non-bool), `ge=1`, `le=100000` `[Awaiting frontend confirmation]` | Frontend has no upper bound |
| `condition` | Required; enum `ResourceCondition` | Required; enum `ResourceCondition` | Exact match |
| `availability` | Required; enum `DonationAvailability` | Required; enum `DonationAvailability` | Exact match |
| `handover_preference` | Required; enum `HandoverPreference` | Required; enum `HandoverPreference` | Exact match |
| `notes` | Optional; trimmed; `length <= 500`; always string | Optional `str = ""`, stripped, `max_length=500` | Exact match |
| `acknowledgedPrototype` | Required boolean `true` in UI form only | **Not present in API payload** | Must NOT be required by backend |

### 6.3 Backend-Only Safeguards `[Proposed — Backend]`
- **Whitespace-only strings:** Pydantic `BeforeValidator` / `StringConstraints(strip_whitespace=True, min_length=1)` rejects `"   "` with `422`.
- **Boolean-as-int rejection:** Python `isinstance(True, int)` is `True`; use Pydantic `StrictInt` or explicit validator so `people_count: true` or `quantity: false` is rejected with `422`.
- **Malformed JSON / wrong Content-Type:** FastAPI returns `422 Unprocessable Entity` automatically.
- **Unknown fields:** Pydantic `model_config = ConfigDict(extra="forbid")` returns `422` on unrecognized keys.

---

## 7. HTTP Status Codes & Error Response Strategy `[Proposed — Backend]`

### 7.1 Status Codes
| Code | When Used |
|---|---|
| `200 OK` | Successful `GET`, `PATCH`, or action endpoint (`approve`, `reject`, `generate`) |
| `201 Created` | Successful resource creation (`POST /api/requests`, `POST /api/donations`, `POST /api/distributions`) |
| `404 Not Found` | Requested `request_id`, `donation_id`, `recommendation_id`, or `distribution_id` does not exist |
| `409 Conflict` | Business rule or state-transition violation (e.g., invalid status transition, insufficient verified available stock during approval, duplicate approval of same recommendation) |
| `422 Unprocessable Entity` | Pydantic schema validation failure (missing fields, invalid enum, duplicate item types, negative/zero quantities, unknown fields, malformed JSON) |
| `500 Internal Server Error` | Unexpected unhandled server/database exception (never exposes stack traces or sensitive details) |

### 7.2 Error Payload Strategy
Use **FastAPI's standard error format** (`{"detail": ...}`) initially to minimize custom boilerplate and keep OpenAPI docs accurate:

- **Validation Error (`422`):** FastAPI default:
  ```json
  {
    "detail": [
      {
        "type": "greater_than_equal",
        "loc": ["body", "people_count"],
        "msg": "Input should be greater than or equal to 1",
        "input": 0
      }
    ]
  }
  ```
- **Domain / Not Found / Conflict Error (`404`, `409`):** Consistent object or string in `detail`:
  ```json
  {
    "detail": {
      "code": "INVALID_STATUS_TRANSITION",
      "message": "Cannot verify a donation with status 'cancelled'."
    }
  }
  ```
- **Frontend Adaptation Required (`ReliefServiceError` / `DonationServiceError`):**
  `ReliefRequestForm.tsx` and `DonationForm.tsx` catch errors and display `error.message` `[Verified — Frontend]`. When the frontend HTTP service adapter parses non-2xx responses, it should format `detail` (array of validation messages or `detail.message`) into a human-readable `ReliefServiceError` / `DonationServiceError` string.

---

## 8. Unresolved Contract Questions (For Team Review)

1. **`ai_assessment` when absent (`Awaiting Frontend Confirmation`):** Backend recommends omitting `ai_assessment` when unassessed (never returning `null`) to align cleanly with `ai_assessment?: ProvisionalAiAssessment`. Confirm this matches expected frontend rendering.
2. **Proposed validation limits (`Awaiting Frontend Confirmation`):** Confirm `max_length=120` for requester/donor names, `max_length=80` for city and locality, `max_length=500` for notes, `1..10000` for `people_count`, and `1..100000` for item `quantity`, and whether frontend validation will mirror these bounds.
3. **Vite `/api` proxy (`Awaiting Frontend Confirmation`):** Confirm adding a `/api -> http://127.0.0.1:8000` proxy in `frontend/vite.config.ts` for local development.
4. **Partial fulfillment visibility on `GET /api/requests` (`Awaiting Frontend Confirmation`):** Confirm whether `ReliefRequest` stays strictly unchanged for intake or if coordinator views want optional additive fulfillment fields.
5. **Coordinator API contracts (`Awaiting Frontend Confirmation`):** Confirm `/api/inventory`, `POST /api/recommendations/generate`, `GET /api/recommendations`, `/api/recommendations/{rec_id}/approve|reject`, `/api/allocations`, and `/api/distributions` schemas early so coordinator UI pages can be built in parallel.
6. **LocalStorage demo data behavior (`Awaiting Frontend Confirmation`):** Confirm that browser `localStorage` demo records will **not** be auto-migrated to SQLite when switching to backend mode.

---

## 9. Frontend Developer Handoff (Copyable Reference for Vibushini)

> Share the summary below with Vibushini to align frontend service adapters and upcoming coordinator pages with the FastAPI backend.

```markdown
# Blanket Run — Backend-to-Frontend Integration Handoff

## 1. Confirmed Public Intake Endpoints
- `POST /api/requests` -> `201 Created` (`ReliefRequest`)
- `GET /api/requests` -> `200 OK` (`ReliefRequest[]`, bare JSON array, newest first)
- `POST /api/donations` -> `201 Created` (`Donation`)
- `GET /api/donations` -> `200 OK` (`Donation[]`, bare JSON array, newest first)
- `GET /api/health` -> `200 OK` (`{ status, service, database, ollama_available, timestamp }`)

## 2. Payload & Response Conventions
- Keep all existing `snake_case` field names and TypeScript enum string literals unchanged.
- Do NOT send `acknowledgedPrototype` in API payloads (UI-only checkbox).
- Server generates:
  - `id`: UUID v4 string
  - `created_at`: UTC ISO 8601 string with `Z` suffix
  - `status`: `"submitted"` (requests) / `"pledged"` (donations)
- `notes`: always serialized as `string` (`""` when empty, never `null`).
- `ai_assessment`: **omitted** from `ReliefRequest` responses when no assessment exists (never `null`).
- Requester self-reported `urgency` is never overwritten by AI assessment.

## 3. Proposed Validation Limits (Backend Enforced -> 422 on violation)
- `requester_name` / `donor_name`: trimmed, 1–120 chars
- `city` / `locality`: trimmed, 1–80 chars
- `notes`: trimmed, 0–500 chars
- `people_count`: integer 1–10,000
- `items`: 1–4 items, no duplicate `item_type`, each `quantity` integer 1–100,000
- Unknown JSON fields are rejected (`extra="forbid"`).

## 4. Error Response Handling
Backend uses FastAPI standard `{"detail": ...}` responses:
- `422 Unprocessable Entity`: `{ "detail": [{ "loc": [...], "msg": "...", "type": "..." }] }`
- `404 Not Found` / `409 Conflict`: `{ "detail": { "code": "...", "message": "..." } }`
In HTTP adapters (`httpReliefService`, `httpDonationService`), parse `detail` into `ReliefServiceError` / `DonationServiceError` so `ReliefRequestForm` and `DonationForm` display clear messages via `error.message`.

## 5. Proposed Coordinator API Endpoints (Demo-Only, No Auth — Trusted Local Only)
- `PATCH /api/requests/{request_id}/status`
- `PATCH /api/donations/{donation_id}/status` (`pledged -> received -> verified`)
- `GET /api/inventory` (verified, reserved, available, distributed, plus pledged/received pipeline)
- `POST /api/recommendations/generate` (triggers Strands/Ollama or deterministic fallback)
- `GET /api/recommendations`
- `POST /api/recommendations/{rec_id}/approve` (human-in-the-loop approval -> reserves stock)
- `POST /api/recommendations/{rec_id}/reject`
- `GET /api/allocations`
- `POST /api/distributions`, `GET /api/distributions`, `PATCH /api/distributions/{dist_id}/status`

## 6. Mock-to-Real API Integration Strategy
- Keep `ReliefService` and `DonationService` TypeScript interfaces intact.
- Add HTTP implementations alongside the existing `localStorage` mocks, toggled via env flag (e.g., `VITE_USE_MOCK_API=false` + optional `VITE_API_BASE_URL`).
- Do NOT auto-migrate `localStorage` demo entries into SQLite; mock mode and backend mode remain separate.

## 7. Proposed Vite Proxy Configuration (Subject to Your Approval)
In `frontend/vite.config.ts`:
```ts
server: {
  proxy: {
    '/api': {
      target: 'http://127.0.0.1:8000',
      changeOrigin: true,
    },
  },
}
```
(Backend will also allow CORS for `http://localhost:5173` and `http://127.0.0.1:5173`.)

## 8. Decisions Awaiting Your Confirmation
1. Confirm omitting `ai_assessment` when unassessed (not `null`).
2. Confirm proposed validation caps (`120` name, `80` city/locality, `1..10000` people, `1..100000` qty) and whether to mirror them in client validation.
3. Confirm Vite `/api` proxy approach for local development.
4. Confirm proposed coordinator API endpoints/shapes before implementing coordinator UI pages.
5. Confirm no automatic `localStorage` -> backend migration.
```
