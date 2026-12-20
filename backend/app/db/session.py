from collections.abc import Generator
from pathlib import Path
from typing import Any

from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from backend.app.core.config import settings
from backend.app.db.base import Base

_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None


def _configure_sqlite_pragmas(dbapi_connection: Any, _: Any) -> None:
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys = ON;")
    cursor.execute("PRAGMA journal_mode = WAL;")
    cursor.execute("PRAGMA busy_timeout = 5000;")
    cursor.close()


def create_db_engine(database_url: str | None = None) -> Engine:
    """Create a SQLAlchemy engine with SQLite foreign-key enforcement."""
    url_str = database_url or settings.database_url
    url = make_url(url_str)
    connect_args: dict[str, Any] = {}
    if url.drivername.startswith("sqlite"):
        connect_args["check_same_thread"] = False

    engine = create_engine(url_str, connect_args=connect_args, future=True)
    if url.drivername.startswith("sqlite"):
        event.listen(engine, "connect", _configure_sqlite_pragmas)
    return engine


def get_engine() -> Engine:
    """Lazily create and return the default application engine."""
    global _engine
    if _engine is None:
        _engine = create_db_engine()
    return _engine


def get_session_factory(engine_override: Engine | None = None) -> sessionmaker[Session]:
    """Return a sessionmaker bound to the default or overridden engine."""
    if engine_override is not None:
        return sessionmaker(
            bind=engine_override,
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    global _SessionLocal
    if _SessionLocal is None:
        _SessionLocal = sessionmaker(
            bind=get_engine(),
            autoflush=False,
            autocommit=False,
            expire_on_commit=False,
        )
    return _SessionLocal


def init_db(engine_override: Engine | None = None) -> None:
    """Create initial prototype tables if they do not exist.

    Note: Base.metadata.create_all is suitable only for initial prototype
    schema creation and is not a schema migration mechanism.
    """
    import backend.app.models  # noqa: F401  # Ensure all models are registered

    target_engine = engine_override or get_engine()
    url = target_engine.url
    if url.drivername.startswith("sqlite") and url.database and url.database != ":memory:":
        Path(url.database).parent.mkdir(parents=True, exist_ok=True)

    Base.metadata.create_all(bind=target_engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency yielding a database session with rollback on error."""
    if settings.public_sandbox_mode:
        # The sandbox replaces this dependency; never fall back to a shared writable database.
        raise RuntimeError("Shared database access is disabled in PUBLIC_SANDBOX_MODE.")
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
