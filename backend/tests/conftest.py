from collections.abc import Generator
from pathlib import Path

import pytest
from sqlalchemy.orm import Session

from backend.app.db.session import create_db_engine, get_session_factory, init_db


@pytest.fixture()
def db_session(tmp_path: Path) -> Generator[Session, None, None]:
    """Provide an isolated temporary SQLite database session per test."""
    db_file = tmp_path / "test_blanket_run.db"
    engine = create_db_engine(f"sqlite:///{db_file.as_posix()}")
    init_db(engine_override=engine)
    session_factory = get_session_factory(engine_override=engine)
    session = session_factory()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()
