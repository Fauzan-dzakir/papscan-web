"""Dependency FastAPI yang dipakai banyak router."""
from __future__ import annotations

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from .ml.registry import ModelManager
from .models import Exam


def get_models(request: Request) -> ModelManager:
    return request.app.state.models


def get_exam(db: Session, exam_id: str) -> Exam:
    exam = db.get(Exam, exam_id)
    if exam is None:
        raise HTTPException(404, f"Pemeriksaan {exam_id} tidak ditemukan.")
    return exam


def ensure_editable(exam: Exam) -> None:
    if exam.status in ("Terverifikasi", "Dikoreksi"):
        raise HTTPException(409, f"Pemeriksaan {exam.id} sudah final ({exam.status}) dan tidak bisa diubah.")
