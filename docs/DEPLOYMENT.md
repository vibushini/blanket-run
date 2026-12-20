# Blanket Run - Public Deployment (Render Free)

Blanket Run runs in three modes. Every public setting is off by default, so the local
application, including the AWS Strands Agents SDK + Ollama path with `AI_ENABLED=true`, runs
exactly as before.

| | Local (default) | Public read-only demo | Interactive public sandbox |
|---|---|---|---|
| Branch | `main` | `deploy/render-public-demo` | `deploy/render-interactive-demo` |
| Backend flag | none | `PUBLIC_DEMO_MODE=true` | `PUBLIC_SANDBOX_MODE=true` |
| Frontend build flag | none | `VITE_PUBLIC_DEMO=true` | `VITE_PUBLIC_SANDBOX=true` |
| Data | Your local SQLite database | One shared synthetic seed | A private synthetic copy per visitor |
| Writes | All workflows | **Disabled** (403) | All workflows, inside the visitor's own sandbox |
| Recommendations | Strands + local Ollama (`qwen2.5:3b`) when `AI_ENABLED=true`, deterministic fallback otherwise | Deterministic matcher, source `ai_disabled` | Deterministic matcher, source `ai_disabled` |

Startup refuses unsafe combinations: both public modes together, either public mode with
`AI_ENABLED=true`, the sandbox with `DEMO_SEED_ON_STARTUP=true`, or a relative `SANDBOX_DIR`.

Live Strands execution (source `strands_ollama`, tool `get_deterministic_matching_proposals`)
is shown in the project video: https://youtu.be/GnwHe8VZIhE

## Interactive sandbox: how it works

- **One service, one origin.** FastAPI serves the React SPA and `/api`, so the frontend's relative
  `/api` calls need no CORS. A single uvicorn worker keeps the sandbox registry in memory.
- **Per-visitor SQLite copy.** At startup a template database is created and seeded through the
  existing service layer (`backend/app/db/demo_seed.py`). Only `GET /api/sandbox/session`
  (called once per page load by the frontend) creates a copy of that template; every other API
  route answers `401 SANDBOX_SESSION_EXPIRED` without a valid sandbox, so parallel reads, crawlers
  and expired tabs cannot each create a sandbox. Every existing route, service, transaction (`BEGIN IMMEDIATE`)
  and inventory rule runs unchanged against that copy. This works because the sandbox replaces the
  single `get_db` dependency that every route already uses. The shared `get_db` refuses to run in
  sandbox mode, so there is never a fallback to a shared writable database.
- **Session identity.**
  - The server generates the token with `secrets.token_urlsafe(32)` (256 bits).
  - It is sent in the cookie `br_sandbox` with the attributes `HttpOnly; Secure; SameSite=Strict;
    Path=/api`. Page scripts cannot read it, and static files and `/api/health` never receive it.
  - The sandbox file name is `sha256(token)` in hex, so the token is never a path, a file name or
    a log entry.
  - Only tokens in the in-memory registry are honoured. A malformed, unknown or expired cookie
    gets `401 SANDBOX_SESSION_EXPIRED` (and the cookie is cleared). The frontend then shows the
    "session expired" notice, creates one fresh sandbox, and repeats a failed **read** once.
    A failed **change** is never repeated automatically.
  - API responses carry `Cache-Control: no-store` and `Vary: Cookie`.
- **Isolation.** A visitor can only reach records inside their own database file. IDs from
  another sandbox simply return 404.
- **Reset.** `POST /api/sandbox/reset` restores only the caller's sandbox from the template. The
  UI asks for confirmation first.
- **No background threads.** Cleanup runs during requests, at most once a minute, and also
  removes leftover sandbox files that no live sandbox owns.
- **Safe lifecycle under concurrency.** A sandbox's files are deleted only by a thread holding
  that sandbox's lock (the same lock every request holds while it uses the database). If a
  sandbox expires or is evicted while a request is running, it is unregistered at once and its
  files are deleted when that request finishes. Capacity is reserved atomically before a template
  copy starts, and a failed copy releases its slot and files.

### Limits (environment variables, defaults in brackets)

| Limit | Variable | Default | Result when reached |
|---|---|---|---|
| Active sandboxes | `SANDBOX_MAX_SESSIONS` | 100 | The least-recently-used sandbox idle for at least `SANDBOX_EVICT_IDLE_AFTER_SECONDS` (900) is evicted; otherwise `503 SANDBOX_CAPACITY_REACHED` |
| Idle expiry | `SANDBOX_IDLE_TTL_SECONDS` | 3600 | Sandbox deleted |
| Absolute lifetime | `SANDBOX_MAX_AGE_SECONDS` | 21600 | Sandbox deleted |
| Storage per sandbox | `SANDBOX_MAX_DB_BYTES` | 4 MiB | `507 SANDBOX_STORAGE_LIMIT` (reset to continue) |
| Relief requests / donations / distributions per sandbox | `SANDBOX_MAX_RELIEF_REQUESTS`, `SANDBOX_MAX_DONATIONS`, `SANDBOX_MAX_DISTRIBUTIONS` | 40 each | `429 SANDBOX_RECORD_LIMIT` |
| Recommendations per sandbox | `SANDBOX_MAX_RECOMMENDATIONS` | 200 | `429 SANDBOX_RECORD_LIMIT` |
| Writes per sandbox | `SANDBOX_WRITES_PER_MINUTE` | 40 | `429 SANDBOX_RATE_LIMITED` with `Retry-After` |
| API requests per client IP | `SANDBOX_REQUESTS_PER_MINUTE_PER_IP` | 300 | `429 SANDBOX_RATE_LIMITED` |
| New sandboxes per client IP | `SANDBOX_NEW_SESSIONS_PER_HOUR_PER_IP` | 20 | `429 SANDBOX_SESSION_RATE_LIMITED` |
| New sandboxes, whole service | `SANDBOX_NEW_SESSIONS_PER_HOUR_GLOBAL` | 300 | `429 SANDBOX_SESSION_RATE_LIMITED` (backstop if client addresses are spoofed) |
| Request body | `SANDBOX_MAX_BODY_BYTES` | 16 KiB | `413 SANDBOX_REQUEST_TOO_LARGE` |
| Time to send the request body | `SANDBOX_BODY_TIMEOUT_SECONDS` | 10 | `408 SANDBOX_REQUEST_TIMEOUT` |
| Requests admitted per sandbox (2 run at once, the rest queue) | `SANDBOX_MAX_CONCURRENT_REQUESTS_PER_SESSION` | 16 | `429 SANDBOX_TOO_MANY_CONCURRENT` |
| Wait for a busy sandbox | `SANDBOX_LOCK_TIMEOUT_SECONDS` | 5 | `503 SANDBOX_BUSY` |
| Simultaneous requests per client address | `SANDBOX_MAX_CONCURRENT_REQUESTS_PER_IP` | 32 | `429 SANDBOX_TOO_MANY_CONCURRENT` |
| Rate-limiter memory | `SANDBOX_RATE_LIMITER_MAX_KEYS` | 10000 per limiter | Oldest entries dropped |
| Concurrent connections | uvicorn `--limit-concurrency` | 64 | `503` |

### Interactive sandbox security settings

**Origin check for changes.** Writes (POST/PATCH/PUT/DELETE) are accepted only when:

1. `Sec-Fetch-Site`, if the browser sent it, is `same-origin`; and
2. the `Origin` header (or, only when `Origin` is absent, the origin of `Referer`) matches an
   allowed origin exactly: scheme, host and port. `null`, malformed origins, origins with
   credentials or paths, and look-alike hosts are rejected with `403 SANDBOX_CROSS_ORIGIN_BLOCKED`.

Allowed origins come from `SANDBOX_ALLOWED_ORIGINS` (comma-separated or a JSON list, each an exact
`scheme://host[:port]`). **Set it on Render**, for example
`SANDBOX_ALLOWED_ORIGINS=https://<your-sandbox-service>.onrender.com`. When it is set, only those
origins are accepted. When it is empty, the request's own `Host` header plus `CORS_ORIGINS` (the
local Vite dev server) are accepted. `X-Forwarded-Host` is never trusted. Command-line clients must
add `-H "Origin: https://<host>"`.

**Client address for rate limits.** `SANDBOX_CLIENT_IP_SOURCE` decides which address the per-client
limits count:

| Value | Uses | When |
|---|---|---|
| `peer` (default) | the TCP peer | local development, or no proxy |
| `forwarded_first` (Dockerfile) | first `X-Forwarded-For` entry | behind a proxy that sets the first entry to the real client, which Render staff stated in 2021 |
| `forwarded_rightmost` | the entry `SANDBOX_TRUSTED_PROXY_HOPS` (default 1) from the right | behind a proxy that appends the connecting address |

uvicorn runs with `--no-proxy-headers`, so it no longer rewrites the client address from a
caller-supplied `X-Forwarded-For` (the previous `--forwarded-allow-ips='*'` trusted any value).
Addresses are validated; IPv6 clients are grouped by /64. A header that cannot be parsed falls
back to the TCP peer.

> **Unverified infrastructure assumption.** Render does not document its `X-Forwarded-For`
> format in its official docs. A Render staff reply on Render's feedback board (2021) says the
> first entry is the real client address; community threads report client-supplied entries being
> kept. Verify it after deploying (see "Verify the deployed sandbox" below) and switch to
> `forwarded_rightmost` if spoofed first entries get separate limits. Whatever the result,
> `SANDBOX_NEW_SESSIONS_PER_HOUR_GLOBAL` and `SANDBOX_MAX_SESSIONS` cap the total.

**Browser headers (sandbox mode only).** Every response gets `Content-Security-Policy`
(`default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:;
connect-src 'self'; object-src 'none'; frame-ancestors 'none'` and related directives),
`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`,
`Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`, a restrictive
`Permissions-Policy`, and `Strict-Transport-Security` when `SANDBOX_COOKIE_SECURE=true`.
`/docs` and `/redoc` get the same headers without the CSP, because Swagger UI loads CDN assets.
Local development and the read-only demo do not get these headers.

### Verify the deployed sandbox

Run these from PowerShell after deploying (replace the URL). They change nothing outside a fresh
sandbox of your own.

```powershell
$Base = "https://<your-sandbox-service>.onrender.com"
# 1. Security headers and cookie attributes
curl.exe -s -D - -o NUL "$Base/api/sandbox/session"
# 2. A cross-origin change is refused (expect 403 SANDBOX_CROSS_ORIGIN_BLOCKED)
curl.exe -s -X POST "$Base/api/requests" -H "Origin: https://evil.example" -H "Content-Type: application/json" -d "{}"
# 3. Spoofed X-Forwarded-For must not bypass the per-client session limit (default 20/hour).
#    Expect 200 for the first requests and 429 before the loop ends. If every request returns
#    200, the first X-Forwarded-For entry is client-controlled: set
#    SANDBOX_CLIENT_IP_SOURCE=forwarded_rightmost in the Render dashboard and run it again.
1..25 | ForEach-Object { curl.exe -s -o NUL -w "%{http_code} " -H "X-Forwarded-For: 198.51.100.$_" "$Base/api/sandbox/session" }
```

Step 3 uses up your own address's hourly allowance of new sandboxes; wait an hour or redeploy
before testing new visitors from the same network.

Measured locally: the template is about 210 KB per sandbox. With 100 active sandboxes the server
used about 105 MB of memory and 21 MB of disk.

## Environment variables (already set in the Dockerfile)

| Variable | Value | Purpose |
|---|---|---|
| `PUBLIC_SANDBOX_MODE` | `true` | Per-visitor sandbox |
| `PUBLIC_DEMO_MODE` | `false` | Read-only guard off |
| `AI_ENABLED` | `false` | Deterministic matching only |
| `DEMO_SEED_ON_STARTUP` | `false` | The sandbox seeds its own template |
| `SANDBOX_DIR` | `/tmp/blanket_run_sandboxes` | Private sandbox directory (mode 0700); at start only leftover sandbox files are removed |
| `FRONTEND_DIST_DIR` | `/app/frontend/dist` | Serve the built SPA |
| `DATABASE_URL` | `sqlite:////tmp/blanket_run_unused_shared.db` | Never opened in sandbox mode |
| `SANDBOX_CLIENT_IP_SOURCE` | `forwarded_first` | Rate-limit address source (see above; verify after deploy) |
| `PORT` | set by Render | Listening port |

Set in the Render dashboard (not in the Dockerfile, because the service URL is not known in
advance): `SANDBOX_ALLOWED_ORIGINS=https://<your-sandbox-service>.onrender.com`.

No secrets, API keys, persistent disk or database service are required.

## Free-tier behaviour

- The service sleeps after 15 minutes without traffic. The next visit takes about a minute.
- **Sandbox data is temporary and not guaranteed to persist.** It is lost when a sandbox is idle
  for an hour, when it reaches its maximum age, when it is evicted under load, and whenever
  Render restarts, redeploys, spins down or replaces the instance. A visitor who returns after
  that starts again from the original demonstration data.

## Rollback to the read-only demo

The read-only deployment is unchanged on branch `deploy/render-public-demo` (commit `0899daa`).
In Render: the service -> Settings -> Build & Deploy -> Branch -> `deploy/render-public-demo` ->
Save, then Manual Deploy -> Deploy latest commit. No environment variables need changing,
because each branch's Dockerfile sets its own mode.
