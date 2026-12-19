# Blanket Run — 4–5 Minute Demo Guide

## 1. Demonstration Objective
Demonstrate end-to-end winter relief coordination with strict inventory conservation, explicit physical verification, deterministic prioritization, and human-in-the-loop approval using `AI_ENABLED=false` and synthetic data.

## 2. Isolated Demo Database Setup
Stop any existing backend server before starting the demo. From the repository root, use temporary PowerShell environment variables and a new, uniquely named SQLite database to preserve existing databases:
```powershell
.\.venv\Scripts\Activate.ps1
$env:AI_ENABLED = "false"
$stamp = Get-Date -Format "yyyyMMdd_HHmmss"
$env:DATABASE_URL = "sqlite:///./backend/data/demo_$stamp.db"
python -c "from backend.app.db.session import init_db; init_db()"
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```
In a second terminal:
```powershell
cd frontend
npm.cmd run dev
```

## 3. Synthetic Demo Scenario (Empty Isolated DB)
- **Relief Request:** `Demo Community Warming Shelter` (`shelter`), `Coimbatore`, `North Zone`, `20` people, `20` blankets, urgency `high`.
- **Donation Pledge:** `Demo Winter Essentials Group`, `Coimbatore`, `North Zone`, `50` blankets pledged, `40` blankets physically verified.

## 4. Walkthrough & Expected Inventory
1. **Submit Request & Pledge** on public pages -> Available stock remains `0` (pledges are not physical stock).
2. **Receive & Partially Verify Donation** (`40` of `50` blankets) on Coordinator Donations page -> Available stock becomes `40`.
3. **Generate Recommendation** on AI Recommendations page (`source: ai_disabled`) -> Proposes `20` blankets (`full` match).
4. **Approve Recommendation** -> Atomically reserves `20` blankets (`20` available, `20` reserved).
5. **Schedule, Dispatch, and Deliver Distribution** on Distributions page -> Delivery moves `20` from `reserved` to `distributed` (`20` available, `0` reserved, `20` distributed) and marks the request `completed`.

## 5. Presenter Responsibilities
- **Vibushini J R:** Public forms, Coordinator Overview, Donations verification UI, and Recommendations/Distributions walkthrough.
- **Kavin:** Architecture overview, inventory conservation (`verified = available + reserved + distributed`), atomic `BEGIN IMMEDIATE` reservation, and deterministic matching / optional Strands+Ollama design.
