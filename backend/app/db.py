"""Koneksi database (SQLAlchemy). Bawaannya SQLite di data/papscan.db.

Untuk PostgreSQL cukup ganti PAPSCAN_DATABASE_URL, misalnya
postgresql+psycopg://user:sandi@localhost/papscan (pasang paket psycopg dulu).
"""
from __future__ import annotations

import logging
from collections.abc import Iterator

from sqlalchemy import create_engine, event, inspect, text
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from sqlalchemy.schema import CreateColumn

log = logging.getLogger("papscan")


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
    for col in upgrade_schema():
        log.info("database lama diperbarui: kolom %s ditambahkan", col)


def upgrade_schema() -> list[str]:
    """Tambahkan kolom baru yang belum ada ke tabel lama (database dari versi aplikasi sebelumnya).

    `create_all` hanya membuat tabel yang belum ada; tabel lama tidak diubah. Kolom baru di models.py karena itu
    harus boleh kosong (NULL) atau punya `server_default`, supaya baris lama tetap sah.
    """
    assert _engine is not None, "panggil init_engine() dulu"
    insp = inspect(_engine)
    quote = _engine.dialect.identifier_preparer.quote
    added: list[str] = []
    with _engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl = CreateColumn(col).compile(dialect=_engine.dialect)
                conn.execute(text(f"ALTER TABLE {quote(table.name)} ADD COLUMN {ddl}"))
                added.append(f"{table.name}.{col.name}")
    return added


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
