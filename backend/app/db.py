"""Koneksi database (SQLAlchemy). Bawaannya SQLite di data/papscan.db.

Untuk PostgreSQL cukup ganti PAPSCAN_DATABASE_URL, misalnya
postgresql+psycopg://user:sandi@localhost/papscan (pasang paket psycopg dulu).
"""
from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker


class Base(DeclarativeBase):
    pass


_engine: Engine | None = None
_SessionLocal: sessionmaker[Session] | None = None


def init_engine(url: str) -> Engine:
    global _engine, _SessionLocal
    if _engine is not None:
        _engine.dispose()
    is_sqlite = url.startswith("sqlite")
    _engine = create_engine(url, connect_args={"check_same_thread": False} if is_sqlite else {})
    if is_sqlite:
        @event.listens_for(_engine, "connect")
        def _sqlite_pragma(conn, _record):  # noqa: ANN001
            cur = conn.cursor()
            cur.execute("PRAGMA foreign_keys=ON")
            cur.execute("PRAGMA journal_mode=WAL")   # baca & tulis bersamaan lebih lancar
            cur.close()
    _SessionLocal = sessionmaker(bind=_engine, expire_on_commit=False)
    return _engine


def create_tables() -> None:
    from . import models  # noqa: F401  (mendaftarkan semua tabel)
    assert _engine is not None, "panggil init_engine() dulu"
    Base.metadata.create_all(_engine)


def new_session() -> Session:
    assert _SessionLocal is not None, "panggil init_engine() dulu"
    return _SessionLocal()


def get_db() -> Iterator[Session]:
    """Dependency FastAPI: satu sesi database per request."""
    db = new_session()
    try:
        yield db
    finally:
        db.close()
