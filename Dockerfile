# Blanket Run - interactive public sandbox image (Render Free web service).
# Each visitor gets a private, temporary, synthetic SQLite sandbox; AI inference stays off.
# The read-only variant lives on branch deploy/render-public-demo (rollback option).
# Local development does not use this file; run the app locally as described in README.md.

# ---- Stage 1: build the React frontend in interactive-sandbox mode ----
FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV VITE_PUBLIC_SANDBOX=true
RUN npm run build

# ---- Stage 2: FastAPI backend serving the API and the built SPA from one origin ----
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    APP_ENV=public-sandbox \
    PUBLIC_SANDBOX_MODE=true \
    PUBLIC_DEMO_MODE=false \
    AI_ENABLED=false \
    DEMO_SEED_ON_STARTUP=false \
    SANDBOX_DIR=/tmp/blanket_run_sandboxes \
    FRONTEND_DIST_DIR=/app/frontend/dist \
    DATABASE_URL=sqlite:////tmp/blanket_run_unused_shared.db \
    SANDBOX_CLIENT_IP_SOURCE=forwarded_rightmost \
    SANDBOX_TRUSTED_PROXY_HOPS=1
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt
COPY backend/ backend/
COPY --from=frontend /app/frontend/dist frontend/dist
RUN useradd --create-home --uid 10001 appuser && chown -R appuser /app
USER appuser
EXPOSE 10000
# Render provides $PORT (default 10000). One worker: the sandbox registry is in-process memory,
# and the free instance has 512 MB / 0.1 CPU. --limit-concurrency answers 503 beyond 64
# simultaneous connections instead of exhausting memory.
# --no-proxy-headers: uvicorn must not rewrite the client address from X-Forwarded-For (with
# --forwarded-allow-ips='*' it trusted whatever the caller sent). The sandbox middleware picks
# the rate-limit address itself, as set by SANDBOX_CLIENT_IP_SOURCE (see docs/DEPLOYMENT.md).
# Set SANDBOX_ALLOWED_ORIGINS=https://<your-service>.onrender.com in the Render dashboard.
CMD ["sh", "-c", "exec uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --limit-concurrency 64 --no-proxy-headers"]
