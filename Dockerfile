# Blanket Run - public read-only demo image (Render Free web service).
# Local development does not use this file; run the app locally as described in README.md.

# ---- Stage 1: build the React frontend in public-demo mode ----
FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
ENV VITE_PUBLIC_DEMO=true
RUN npm run build

# ---- Stage 2: FastAPI backend serving the API and the built SPA from one origin ----
FROM python:3.11-slim
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    APP_ENV=public-demo \
    PUBLIC_DEMO_MODE=true \
    AI_ENABLED=false \
    DEMO_SEED_ON_STARTUP=true \
    FRONTEND_DIST_DIR=/app/frontend/dist \
    DATABASE_URL=sqlite:////tmp/blanket_run_public_demo.db
WORKDIR /app
COPY backend/requirements.txt backend/requirements.txt
RUN pip install -r backend/requirements.txt
COPY backend/ backend/
COPY --from=frontend /app/frontend/dist frontend/dist
RUN useradd --create-home --uid 10001 appuser && chown -R appuser /app
USER appuser
EXPOSE 10000
# Render provides $PORT (default 10000). One worker: SQLite + 512 MB free instance.
CMD ["sh", "-c", "exec uvicorn backend.app.main:app --host 0.0.0.0 --port ${PORT:-10000} --workers 1 --proxy-headers --forwarded-allow-ips='*'"]
