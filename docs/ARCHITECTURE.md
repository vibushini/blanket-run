# Blanket Run — System Architecture

## 1. High-Level Architecture

Blanket Run is a local-first full-stack prototype. The React frontend communicates with the FastAPI backend over `/api/*` via the Vite development proxy (`http://127.0.0.1:8000`). The deterministic matching path is verified; the optional AWS Strands Agents SDK + local Ollama (`qwen2.5:3b`) path is disabled by default and can be enabled with `AI_ENABLED=true`. A successful live execution has been reported by a team member; original evidence review is pending.

```mermaid
flowchart LR
    U[Public Users & Coordinators] --> FE[React + TypeScript + Vite Frontend]
    FE -->|/api/* proxy| API[FastAPI Routers]
    API --> SVC[Business Services]
    SVC --> MATCH[Deterministic Matching Engine]
    SVC --> ORM[SQLAlchemy 2 ORM]
    ORM --> DB[(SQLite: WAL + FK)]
    SVC -.->|AI_ENABLED=true optional| STRANDS[Strands Agents SDK + Read-Only Tools]
    STRANDS -.->|Optional local inference| OLLAMA[Local Ollama qwen2.5:3b]
```

## 2. Core Architectural Guarantees

- **Inventory Lot Accounting:** `InventoryLot` is authoritative for physical stock (`available_qty = verified_qty - reserved_qty - distributed_qty`). Pledged and received-unverified donations are excluded.
- **Urgency-Based Prioritization:** Deterministic scoring (`critical > high > medium > low`) with bounded secondary weights (`people_count`, age, outstanding volume) and deterministic tie-breakers (`created_at ASC, id ASC`).
- **Location Preference:** Case-insensitive string matching on `city` and `locality` (`same_locality` > `same_city` > `nonlocal`), not geographic distance routing.
- **Human-in-the-Loop Approval:** Recommendations are advisory (`pending_review`). Only coordinator approval (`POST /api/recommendations/{id}/approve`) executes a `BEGIN IMMEDIATE` transaction with conditional `UPDATE`s to reserve stock and create an `AllocationPlan`.
- **Auditability:** Every significant lifecycle event appends an `AuditEvent` row within the same atomic transaction.

## 3. Request-to-Delivery Lifecycle

```mermaid
sequenceDiagram
    participant R as Requester / Donor
    participant C as Coordinator UI
    participant B as FastAPI + Services
    participant DB as SQLite

    R->>B: POST /api/requests & POST /api/donations
    B->>DB: Persist submitted request & pledged donation
    C->>B: PATCH /api/donations/{id}/status (received -> verified)
    B->>DB: Create InventoryLot (available_qty = verified_qty)
    C->>B: POST /api/recommendations/generate
    B->>DB: Run deterministic matching & save pending_review
    C->>B: POST /api/recommendations/{id}/approve
    B->>DB: BEGIN IMMEDIATE -> reserve stock + create AllocationPlan
    C->>B: POST /api/distributions & PATCH status (in_transit -> delivered)
    B->>DB: Move reserved_qty -> distributed_qty; complete request if 100% delivered
```
