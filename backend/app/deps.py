"""Dependency FastAPI yang dipakai banyak router."""
from __future__ import annotations

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from . import labels as L
from .ml.registry import ModelManager
from .models import Exam
from .services import FINAL_STATUSES, edit_window


def get_models(request: Request) -> ModelManager:
    return request.app.state.models


def get_exam(db: Session, exam_id: str) -> Exam:
    exam = db.get(Exam, exam_id)
    if exam is None:
        raise HTTPException(404, f"Pemeriksaan {exam_id} tidak ditemukan.")
    return exam


def ensure_editable(exam: Exam) -> None:
    """Gambar, sel, dan evaluasi biasa hanya boleh diubah sebelum pemeriksaan final."""
    if exam.status in FINAL_STATUSES:
        raise HTTPException(409, f"Pemeriksaan {exam.id} sudah final ({exam.status}) dan tidak bisa diubah.")


def ensure_revisable(exam: Exam) -> None:
    """Hasil final boleh diubah dokter selama batas waktu perubahan (bawaan 30 hari sejak diverifikasi)."""
    if exam.status not in FINAL_STATUSES:
        raise HTTPException(409, f"Pemeriksaan {exam.id} belum final. Selesaikan evaluasinya di halaman Hasil Analisis.")
    ok, until, _ = edit_window(exam)
    if not ok:
        raise HTTPException(409, f"Batas waktu perubahan pemeriksaan {exam.id} sudah lewat "
                                 f"({L.datetime_label(until)}). Hasilnya sudah terkunci.")
