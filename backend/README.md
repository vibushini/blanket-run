# Blanket Run — Backend

Local-first, demo-only FastAPI backend for the Blanket Run winter relief coordination prototype.

## Limitations

- **Demo-Only & Local-Only:** Designed strictly for local hackathon demonstration using synthetic data. No authentication, production security controls, or emergency dispatch capabilities are enabled.

## Local Setup (Windows)

1. Activate the virtual environment from the repository root:

```powershell
.\.venv\Scripts\Activate.ps1
```

2. Install dependencies (for future developers; already installed in the verified workspace):

```powershell
pip install -r backend/requirements.txt
```

3. Optional configuration: copy `backend/.env.example` to `backend/.env` if you need to override defaults (`APP_NAME`, `APP_VERSION`, `APP_ENV`, `API_PREFIX`, `LOG_LEVEL`, `CORS_ORIGINS`).

## Running the Server

Start Uvicorn from the repository root:

```powershell
python -m uvicorn backend.app.main:app --host 127.0.0.1 --port 8000
```

- **Health endpoint:** `http://127.0.0.1:8000/api/health`
- **Swagger documentation:** `http://127.0.0.1:8000/docs`

## Running Tests

Run the test suite from the repository root:

```powershell
python -m pytest backend/tests -q
```
