"""Dashboard dokter dan antrean Review & Evaluasi.

Bentuk JSON sama dengan `doctorDashboard`, `unverified`, `lowConfidence`, dan `corrected` di src/mocks/exams.ts,
kecuali `img` yang sekarang berupa URL gambar sel (bukan kunci gambar contoh).
"""
from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, selectinload

from .. import labels as L
from ..db import get_db
from ..models import Cell, Correction, Exam, User
from ..security import require_dokter
from ..services import (FINAL_STATUSES, OPEN_STATUSES, cell_out, exam_result, get_threshold, min_confidence,
                        needs_review, second_guess)
from ..storage import file_url

router = APIRouter(prefix="/api", tags=["dokter"])


def short_doctor(name: str) -> str:
    """'dr. Rina Lestari' → 'dr. Rina' (format kolom dokter di tabel koreksi)."""
    parts = name.split()
    if parts and parts[0].lower().rstrip(".") == "dr" and len(parts) > 1:
        return f"dr. {parts[1]}"
    return parts[0] if parts else name


def month_start_utc(year: int, month: int) -> datetime:
    """Awal bulan waktu lokal klinik, dikonversi ke UTC naive (format database)."""
    tz = L.now_local().tzinfo
    return datetime(year, month, 1, tzinfo=tz).astimezone(timezone.utc).replace(tzinfo=None)


def correction_status(c: Correction) -> str:
    if c.used_in_version:
        return f"Dipakai di {c.used_in_version}"
    if c.reviewed and not c.use:
        return "Dibuang"
    return "Masuk dataset"


@router.get("/dashboard")
def doctor_dashboard(db: Session = Depends(get_db), user: User = Depends(require_dokter)):
    now = L.now_local()
    start = month_start_utc(now.year, now.month)
    prev = month_start_utc(now.year - (now.month == 1), 12 if now.month == 1 else now.month - 1)
    threshold = get_threshold(db)

    month_exams = (db.query(Exam).options(selectinload(Exam.cells))
                   .filter(Exam.status != "Draft", Exam.created_at >= start).all())
    prev_count = db.query(Exam).filter(Exam.status != "Draft", Exam.created_at >= prev,
                                       Exam.created_at < start).count()
    abnormal = sum(exam_result(e) == "Abnormal" for e in month_exams)

    n_weeks = 5 if now.day > 28 else 4          # tanggal 29–31 masuk "Minggu 5"
    weekly = [{"label": f"Minggu {i + 1}", "normal": 0, "abnormal": 0} for i in range(n_weeks)]
    abn_types = L.abnormal_types()
    type_count = {t: 0 for t in abn_types}
    for e in month_exams:
        week = min(len(weekly), (L.local(e.created_at).day - 1) // 7 + 1) - 1
        weekly[week]["abnormal" if exam_result(e) == "Abnormal" else "normal"] += 1
        for c in e.cells:
            if c.final_type in type_count:
                type_count[c.final_type] += 1

    corrections = (db.query(Correction).join(Exam, Exam.id == Correction.exam_id)
                   .filter(Correction.doctor_id == user.id, Correction.created_at >= start,
                           Exam.status.in_(FINAL_STATUSES)).count())
    review = (db.query(Exam).options(selectinload(Exam.cells), selectinload(Exam.patient))
              .filter(Exam.status == "Perlu ditinjau").order_by(Exam.created_at.desc()).all())
    return {
        "month": f"{L.BULAN_PANJANG[now.month - 1]} {now.year}",
        "examsThisMonth": len(month_exams),
        "examsDelta": len(month_exams) - prev_count,
        "abnormal": abnormal,
        "abnormalPct": round(abnormal / len(month_exams) * 100) if month_exams else 0,
        "needReview": len(review),
        "corrections": corrections,
        "weekly": weekly,
        "abnormalTypes": sorted(({"type": t, "count": n} for t, n in type_count.items()), key=lambda d: -d["count"]),
        "toReview": [{"name": e.patient.name, "rm": e.patient_id, "date": L.date_label(e.created_at),
                      "result": exam_result(e), "conf": min_confidence(e), "exam": e.id} for e in review[:5]],
        "threshold": threshold,
    }


@router.get("/review")
def review_queues(db: Session = Depends(get_db), _: User = Depends(require_dokter)):
    threshold = get_threshold(db)
    open_exams = (db.query(Exam).options(selectinload(Exam.cells), selectinload(Exam.patient))
                  .filter(Exam.status.in_(OPEN_STATUSES)).order_by(Exam.created_at).all())
    unverified, low = [], []
    for e in open_exams:
        n_abn = sum(L.group_of(c.predicted) == "Abnormal" for c in e.cells)
        unverified.append({"date": L.date_label(e.created_at), "patient": e.patient.name, "id": e.id,
                           "result": exam_result(e), "abn": f"{n_abn} dari {len(e.cells)}",
                           "low": min_confidence(e), "status": e.status})
        for c in e.cells:
            if needs_review(c, threshold):
                low.append({"cell": c.n, "img": file_url(e.id, "cells", c.view_file), "patient": e.patient.name,
                            "exam": e.id, "guess": c.predicted, "conf": c.confidence, "second": second_guess(c),
                            "flagged": c.flagged})
    corr = (db.query(Correction).join(Exam, Exam.id == Correction.exam_id)
            .options(selectinload(Correction.doctor), selectinload(Correction.cell))
            .filter(Exam.status.in_(FINAL_STATUSES)).order_by(Correction.created_at.desc()).limit(200).all())
    patients = {e.id: e.patient.name for e in db.query(Exam).options(selectinload(Exam.patient))
                .filter(Exam.id.in_({c.exam_id for c in corr}))}
    corrected = [{"date": L.date_label(c.created_at), "patient": patients.get(c.exam_id, "-"), "cell": c.cell.n,
                  "from": c.from_type, "to": c.to_type, "doctor": short_doctor(c.doctor.name),
                  "status": correction_status(c), "exam": c.exam_id} for c in corr]
    return {"unverified": unverified, "lowConfidence": low, "corrected": corrected, "threshold": threshold}


@router.get("/cells/recent")
def recent_cells(limit: int = 12, db: Session = Depends(get_db), _: User = Depends(require_dokter)):
    """Sel terbaru dari pemeriksaan final (contoh galeri). Opsional untuk halaman dashboard."""
    threshold = get_threshold(db)
    cells = (db.query(Cell).join(Exam).filter(Exam.status.in_(FINAL_STATUSES))
             .order_by(Exam.finalized_at.desc(), Cell.n).limit(max(1, min(limit, 60))).all())
    return [cell_out(c, threshold) for c in cells]
