# Blanket Run - Public Read-Only Demo Deployment (Render Free)

This branch (`deploy/render-public-demo`) adds an **optional, isolated** public demo. All new
behaviour is off by default, so the local application, including the AWS Strands Agents SDK +
Ollama path with `AI_ENABLED=true`, runs exactly as before.

## Public demo vs. local build

| | Public demo (Render) | Local build |
|---|---|---|
| Data | Synthetic seed, rebuilt on every start | Your local SQLite database |
| Writes | **Disabled** (read-only) | All workflows enabled |
| Recommendations | Deterministic matcher, source `ai_disabled` | Strands + local Ollama (`qwen2.5:3b`) when `AI_ENABLED=true`, deterministic fallback otherwise |
| AI inference | Off (not feasible on a 512 MB free instance) | Local Ollama |

Live Strands execution (source `strands_ollama`, tool `get_deterministic_matching_proposals`)
is shown in the project video: https://youtu.be/GnwHe8VZIhE

## How it works

- One Docker web service serves the React SPA and the FastAPI API from the same origin, so the
  frontend's relative `/api` calls, CORS and the Vite dev proxy need no changes.
- `PUBLIC_DEMO_MODE=true`: a middleware returns `403 PUBLIC_DEMO_READ_ONLY` for every
  non-GET/HEAD/OPTIONS request. The frontend build (`VITE_PUBLIC_DEMO=true`) also blocks writes
  before any network call, disables the public form submit buttons and shows a demo banner, so
  nothing a visitor types is sent or stored.
- `DEMO_SEED_ON_STARTUP=true`: on start, tables are created and an idempotent synthetic dataset
  is seeded through the existing service layer (inventory accounting and audit events intact).
  It includes the recorded walkthrough (20 requested, 50 pledged, 40 verified, 20 delivered:
  40 = 20 + 0 + 20), a recommendation awaiting review, an unmet critical request, a pledged-only
  donation and a received-but-unverified donation.
- The settings validator refuses `PUBLIC_DEMO_MODE=true` with `AI_ENABLED=true`.

## Environment variables (already set in the Dockerfile)

| Variable | Value | Purpose |
|---|---|---|
| `PUBLIC_DEMO_MODE` | `true` | Read-only API guard |
| `AI_ENABLED` | `false` | Deterministic matching only |
| `DEMO_SEED_ON_STARTUP` | `true` | Create tables + seed synthetic data |
| `FRONTEND_DIST_DIR` | `/app/frontend/dist` | Serve the built SPA |
| `DATABASE_URL` | `sqlite:////tmp/blanket_run_public_demo.db` | Ephemeral demo database |
| `PORT` | set by Render | Listening port |

No secrets are required.

## Free-tier behaviour

- The service sleeps after 15 minutes without traffic; the next visit takes about a minute.
- The filesystem is ephemeral: the demo database is rebuilt from the synthetic seed on every
  restart, spin-up and redeploy. Because the demo is read-only, nothing is lost.

## Rollback

1. Render dashboard -> the service -> Settings -> Suspend (or Delete Web Service).
2. `git checkout main` then `git branch -D deploy/render-public-demo` (and delete the remote
   branch if you pushed it). `main` is never modified by this branch.
