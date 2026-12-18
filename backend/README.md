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

## Database Initialization

The default database is backend/data/blanket_run.db.

Initialize the database from the repository root:

    python -c "from backend.app.db.session import init_db; init_db(); print('Database initialized successfully')"

SQLite uses foreign key enforcement, WAL mode and a 5000 ms busy timeout.

DATABASE_URL can be overridden using backend/.env.

SQLAlchemy create_all is for initial prototype schema creation only, not migrations.

Local database files are excluded from Git. Use synthetic data only.

