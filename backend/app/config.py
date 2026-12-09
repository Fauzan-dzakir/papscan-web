"""Pengaturan backend PapScan.

Semua nilai bisa diubah lewat environment variable atau file `backend/.env`
(contoh lengkap ada di `.env.example`). Nilai bawaan sudah cocok untuk dijalankan
di laptop pengembang.
"""
from __future__ import annotations

import os
from dataclasses import dataclass
from datetime import timedelta, timezone
from functools import lru_cache
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent  # folder backend/


def _load_dotenv(path: Path) -> None:
    """Baca file .env sederhana (KEY=VALUE per baris). Env yang sudah ada tidak ditimpa."""
    if not path.is_file():
        return
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        value = value.split(" #", 1)[0].strip().strip('"').strip("'")
        os.environ.setdefault(key.strip(), value)


def _env(name: str, default: str) -> str:
    return os.environ.get(name, default).strip()


def _bool(name: str, default: bool) -> bool:
    raw = os.environ.get(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "ya", "yes", "on")


def _path(name: str, default: Path) -> Path:
    raw = os.environ.get(name, "").strip()
    p = Path(raw) if raw else default
    return p if p.is_absolute() else (BASE_DIR / p).resolve()


@dataclass(frozen=True)
class Settings:
    data_dir: Path            # database, gambar upload, crop sel
    model_dir: Path           # folder bundle model (satu subfolder per versi)
    database_url: str
    versi: int                # perlakuan metaplastic, harus sama dengan groupOf() di frontend
    allow_demo_model: bool    # boleh pakai prediksi DEMO bila belum ada model asli
    model_override: str       # paksa model tertentu di dalam bundle, mis. "S2_effnet_b0" ("" = ikut bundle)
    device: str               # auto | cpu | cuda
    torch_threads: int        # 0 = biarkan PyTorch memilih
    utc_offset_hours: int     # 7 = WIB, 8 = WITA, 9 = WIT
    session_hours: int
    remember_days: int
    cookie_secure: bool       # True bila backend diakses lewat HTTPS
    cors_origins: tuple[str, ...]
    frontend_dist: Path | None
    max_upload_mb: int
    min_side_px: int
    max_cells: int
    sharpness_min: float
    storage_max_gb: float
    min_feedback: int
    default_threshold: int
    pbkdf2_iterations: int
    edit_days: int            # hasil final masih bisa diubah dokter selama N hari sejak diverifikasi

    @property
    def tz(self) -> timezone:
        return timezone(timedelta(hours=self.utc_offset_hours))

    @property
    def exams_dir(self) -> Path:
        return self.data_dir / "exams"

    @property
    def exports_dir(self) -> Path:
        return self.data_dir / "exports"


@lru_cache
def get_settings() -> Settings:
    _load_dotenv(BASE_DIR / ".env")
    data_dir = _path("PAPSCAN_DATA_DIR", BASE_DIR / "data")
    dist_raw = os.environ.get("PAPSCAN_FRONTEND_DIST")
    if dist_raw is None:
        dist = (BASE_DIR.parent / "dist").resolve()      # hasil `npm run build` frontend
    else:
        dist = _path("PAPSCAN_FRONTEND_DIST", BASE_DIR) if dist_raw.strip() else None
    versi = int(_env("PAPSCAN_VERSI", "2"))
    if versi not in (1, 2, 3):
        raise ValueError("PAPSCAN_VERSI harus 1, 2, atau 3")
    return Settings(
        data_dir=data_dir,
        model_dir=_path("PAPSCAN_MODEL_DIR", BASE_DIR / "models"),
        database_url=_env("PAPSCAN_DATABASE_URL", f"sqlite:///{(data_dir / 'papscan.db').as_posix()}"),
        versi=versi,
        allow_demo_model=_bool("PAPSCAN_ALLOW_DEMO", False),
        model_override=_env("PAPSCAN_MODEL", ""),
        device=_env("PAPSCAN_DEVICE", "auto"),
        torch_threads=int(_env("PAPSCAN_TORCH_THREADS", "0")),
        utc_offset_hours=int(_env("PAPSCAN_UTC_OFFSET", "7")),
        session_hours=int(_env("PAPSCAN_SESSION_HOURS", "12")),
        remember_days=int(_env("PAPSCAN_REMEMBER_DAYS", "30")),
        cookie_secure=_bool("PAPSCAN_COOKIE_SECURE", False),
        cors_origins=tuple(o.strip() for o in _env("PAPSCAN_CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()),
        frontend_dist=dist if dist and (dist / "index.html").is_file() else None,
        max_upload_mb=int(_env("PAPSCAN_MAX_UPLOAD_MB", "20")),
        min_side_px=int(_env("PAPSCAN_MIN_SIDE_PX", "1024")),
        max_cells=int(_env("PAPSCAN_MAX_CELLS", "60")),
        sharpness_min=float(_env("PAPSCAN_SHARPNESS_MIN", "5")),
        storage_max_gb=float(_env("PAPSCAN_STORAGE_MAX_GB", "50")),
        min_feedback=int(_env("PAPSCAN_MIN_FEEDBACK", "100")),
        default_threshold=int(_env("PAPSCAN_THRESHOLD", "70")),
        pbkdf2_iterations=int(_env("PAPSCAN_PBKDF2_ITER", "600000")),
        edit_days=max(0, int(_env("PAPSCAN_EDIT_DAYS", "30"))),
    )
