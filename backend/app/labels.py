"""Jenis sel, kelompok Normal/Abnormal, dan label tanggal berbahasa Indonesia.

Urutan CELL_TYPES = urutan label model di notebook (0 S-I, 1 Para, 2 Meta, 3 Koilo, 4 Dysk)
dan sama dengan CELL_TYPES di frontend (src/lib/cells.ts).
"""
from __future__ import annotations

from datetime import datetime, timezone

from .config import get_settings

CELL_TYPES = ["Superficial-Intermediate", "Parabasal", "Metaplastic", "Koilocytotic", "Dyskeratotic"]
SHORT = {"Superficial-Intermediate": "S-I", "Parabasal": "Para", "Metaplastic": "Meta",
         "Koilocytotic": "Koilo", "Dyskeratotic": "Dysk"}

BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]
BULAN_PANJANG = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus",
                 "September", "Oktober", "November", "Desember"]


def abnormal_types(versi: int | None = None) -> list[str]:
    """VERSI 1: metaplastic normal. VERSI 2 dan 3: metaplastic abnormal (aturan dokter, sama dengan frontend)."""
    versi = versi or get_settings().versi
    if versi == 1:
        return ["Koilocytotic", "Dyskeratotic"]
    return ["Metaplastic", "Koilocytotic", "Dyskeratotic"]


def group_of(cell_type: str, versi: int | None = None) -> str:
    return "Abnormal" if cell_type in abnormal_types(versi) else "Normal"


def exam_group(types: list[str]) -> str:
    """Pemeriksaan Abnormal bila minimal satu sel abnormal."""
    return "Abnormal" if any(group_of(t) == "Abnormal" for t in types) else "Normal"


# ---------- waktu ----------

def local(dt: datetime) -> datetime:
    """UTC (naive, dari database) → waktu lokal klinik."""
    return dt.replace(tzinfo=timezone.utc).astimezone(get_settings().tz)


def now_local() -> datetime:
    return datetime.now(timezone.utc).astimezone(get_settings().tz)


def date_label(dt: datetime | None, long: bool = False) -> str:
    """'4 Des 2026' (atau '4 Desember 2026')."""
    if dt is None:
        return "-"
    d = local(dt)
    return f"{d.day} {(BULAN_PANJANG if long else BULAN)[d.month - 1]} {d.year}"


def date_sort(dt: datetime | None) -> int:
    if dt is None:
        return 0
    d = local(dt)
    return d.year * 10000 + d.month * 100 + d.day


def time_label(dt: datetime | None) -> str:
    """'14.05'"""
    return local(dt).strftime("%H.%M") if dt else ""


def datetime_label(dt: datetime | None) -> str:
    """'3 Des 2026, 09.31'"""
    return f"{date_label(dt)}, {time_label(dt)}" if dt else "-"


def month_label(d: datetime) -> str:
    return f"{BULAN_PANJANG[d.month - 1]} {d.year}"


def month_year_label(dt: datetime | None) -> str:
    """'Des 2026' (kolom 'sejak' pengguna)."""
    if dt is None:
        return "-"
    d = local(dt)
    return f"{BULAN[d.month - 1]} {d.year}"


def last_login_label(dt: datetime | None) -> str:
    """'Hari ini, 14.40' / 'Kemarin, 16.20' / '1 Des 2026' / 'Belum pernah'."""
    if dt is None:
        return "Belum pernah"
    d, today = local(dt).date(), now_local().date()
    if d == today:
        return f"Hari ini, {time_label(dt)}"
    if (today - d).days == 1:
        return f"Kemarin, {time_label(dt)}"
    return date_label(dt)


def iso(dt: datetime | None) -> str | None:
    return dt.replace(tzinfo=timezone.utc).isoformat() if dt else None


def initials(name: str) -> str:
    words = [w for w in name.replace("dr.", "").replace("Dr.", "").split() if w]
    return "".join(w[0].upper() for w in words[:2]) or "?"
