"""Lokasi file di disk.

data/
  papscan.db
  exams/<ID pemeriksaan>/fields/<id gambar>.<ext>   gambar lapang pandang asli
  exams/<ID pemeriksaan>/cells/<acak>_crop.png       crop sel resolusi asli (untuk dataset feedback)
  exams/<ID pemeriksaan>/cells/<acak>_view.jpg       input model 224×224 (ditampilkan di web)
  exams/<ID pemeriksaan>/cells/<acak>_cam.png        heatmap Grad-CAM transparan
  exports/<job>.zip                                  dataset feedback untuk latih ulang
"""
from __future__ import annotations

import re
import shutil
from pathlib import Path

from .config import get_settings

KINDS = ("fields", "cells")
_SAFE = re.compile(r"^[A-Za-z0-9_.-]+$")


def exam_dir(exam_id: str, kind: str) -> Path:
    assert kind in KINDS
    p = get_settings().exams_dir / exam_id / kind
    p.mkdir(parents=True, exist_ok=True)
    return p


def file_url(exam_id: str, kind: str, name: str) -> str:
    """URL relatif yang disajikan routers/files.py (butuh login)."""
    return f"/api/files/exams/{exam_id}/{kind}/{name}"


def resolve(exam_id: str, kind: str, name: str) -> Path | None:
    """Path file yang aman (tanpa '..' atau karakter aneh), atau None."""
    if kind not in KINDS or not (_SAFE.match(exam_id) and _SAFE.match(name)) or ".." in name:
        return None
    root = get_settings().exams_dir.resolve()
    p = (root / exam_id / kind / name).resolve()
    if root not in p.parents or not p.is_file():
        return None
    return p


def remove_file(exam_id: str, kind: str, name: str | None) -> None:
    if not name:
        return
    p = resolve(exam_id, kind, name)
    if p is not None:
        p.unlink(missing_ok=True)


def remove_exam_files(exam_id: str) -> None:
    if _SAFE.match(exam_id):
        shutil.rmtree(get_settings().exams_dir / exam_id, ignore_errors=True)


def folder_size_bytes(path: Path) -> int:
    if not path.exists():
        return 0
    return sum(f.stat().st_size for f in path.rglob("*") if f.is_file())
