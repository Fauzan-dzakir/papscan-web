"""Logika bersama router: ubah baris database ke bentuk JSON frontend, nomor otomatis, pengaturan, audit."""
from __future__ import annotations

import math
from datetime import date, datetime, timedelta
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from . import labels as L
from .config import get_settings
from .models import AuditLog, Cell, Correction, Exam, ExamImage, Patient, Setting, User, utcnow
from .schemas import (CellResultOut, EvaluationOut, ExamRecordOut, FieldOut, Heat, ImageOut, PatientOut, UserOut)
from .storage import file_url

FINAL_STATUSES = ("Terverifikasi", "Dikoreksi")
OPEN_STATUSES = ("Perlu ditinjau", "Menunggu verifikasi")


# ---------- audit & pengaturan ----------

def audit(db: Session, user: User | None, action: str, entity: str = "", entity_id: str = "", **detail: Any) -> None:
    db.add(AuditLog(user_id=user.id if user else None, action=action, entity=entity,
                    entity_id=str(entity_id), detail=detail))


def get_setting(db: Session, key: str, default: Any) -> Any:
    row = db.get(Setting, key)
    return row.value if row is not None else default


def set_setting(db: Session, key: str, value: Any, by: str) -> None:
    row = db.get(Setting, key)
    if row is None:
        db.add(Setting(key=key, value=value, updated_by=by, updated_at=utcnow()))
    else:
        row.value, row.updated_by, row.updated_at = value, by, utcnow()


def get_threshold(db: Session) -> int:
    return int(get_setting(db, "threshold", get_settings().default_threshold))


def threshold_changed_label(db: Session) -> str:
    row = db.get(Setting, "threshold")
    if row is None:
        return f"belum pernah (bawaan {get_settings().default_threshold}%)"
    return f"{L.date_label(row.updated_at)} oleh {row.updated_by}"


# ---------- akun ----------

def user_out(u: User) -> UserOut:
    return UserOut(id=str(u.id), name=u.name, username=u.username, role=u.role, initials=L.initials(u.name),
                   status="Aktif" if u.active else "Nonaktif", last_login=L.last_login_label(u.last_login_at),
                   str_number=u.str_number, since=L.month_year_label(u.created_at),
                   must_change_password=u.must_change_password)


# ---------- pasien ----------

def parse_ddmmyyyy(text: str) -> date | None:
    """'12/03/1988' → date. String kosong → None. Format salah → ValueError."""
    text = (text or "").strip()
    if not text:
        return None
    d, m, y = text.split("/")
    return date(int(y), int(m), int(d))


def fmt_ddmmyyyy(d: date | None) -> str:
    return d.strftime("%d/%m/%Y") if d else ""


def age_of(p: Patient) -> int:
    if p.birth_date:
        today = L.now_local().date()
        b = p.birth_date
        return today.year - b.year - ((today.month, today.day) < (b.month, b.day))
    return p.age_years or 0


def patient_stats(db: Session, patient_ids: list[str] | None = None) -> dict[str, tuple[int, datetime, str]]:
    """Per pasien: (jumlah pemeriksaan final, tanggal terakhir, hasil terakhir). Hanya pemeriksaan final."""
    q = db.query(Exam.patient_id, Exam.created_at, Exam.final_result).filter(Exam.status.in_(FINAL_STATUSES))
    if patient_ids is not None:
        q = q.filter(Exam.patient_id.in_(patient_ids))
    out: dict[str, tuple[int, datetime, str]] = {}
    for pid, created, result in q.order_by(Exam.created_at):
        n = out.get(pid, (0, created, result))[0]
        out[pid] = (n + 1, created, result or "Normal")
    return out


def patient_out(p: Patient, stats: dict[str, tuple[int, datetime, str]]) -> PatientOut:
    n, last, result = stats.get(p.id, (0, None, None))
    return PatientOut(
        id=p.id, name=p.name, age=age_of(p), birth_date=fmt_ddmmyyyy(p.birth_date), phone=p.phone,
        address=p.address, hpht=p.hpht, contraception=p.contraception, had_pap_before=p.had_pap_before or n > 0,
        note=p.note, exam_count=n, last_exam=L.date_label(last) if last else "-", last_exam_sort=L.date_sort(last),
        last_result=result or "Belum diperiksa", registered=L.date_label(p.created_at))


def next_rm(db: Session) -> tuple[str, int]:
    seq = (db.query(func.max(Patient.seq)).scalar() or 0) + 1
    return f"RM-{seq:05d}", seq


# ---------- pemeriksaan ----------

def next_exam_id(db: Session) -> tuple[str, int, int]:
    year = L.now_local().year
    seq = (db.query(func.max(Exam.seq)).filter(Exam.year == year).scalar() or 0) + 1
    return f"PS-{year}-{seq:04d}", year, seq


def next_report_id(db: Session) -> str:
    now = L.now_local()
    prefix = f"LP-{now.year}-{now.month:02d}-"
    last = db.query(func.max(Exam.report_id)).filter(Exam.report_id.like(prefix + "%")).scalar()
    seq = int(last.rsplit("-", 1)[1]) + 1 if last else 1
    return f"{prefix}{seq:04d}"


def exam_result(e: Exam) -> str | None:
    """Hasil yang ditampilkan: kesimpulan dokter bila sudah final, selain itu hasil model."""
    return e.final_result or e.model_result


def cells_result(e: Exam) -> str | None:
    """Hasil menurut sel saja (jenis akhir setelah evaluasi dokter): Abnormal bila minimal satu sel abnormal."""
    return L.exam_group([c.final_type for c in e.cells]) if e.cells else None


def edit_deadline(e: Exam) -> datetime | None:
    """Batas waktu perubahan hasil final: `edit_days` hari sejak pemeriksaan pertama kali diverifikasi."""
    if e.status not in FINAL_STATUSES or e.finalized_at is None:
        return None
    return e.finalized_at + timedelta(days=get_settings().edit_days)


def edit_window(e: Exam) -> tuple[bool, datetime | None, int | None]:
    """(masih bisa diubah, batas waktu, sisa hari dibulatkan ke atas). Belum final → (False, None, None)."""
    until = edit_deadline(e)
    if until is None:
        return False, None, None
    left = (until - utcnow()).total_seconds()
    return (True, until, math.ceil(left / 86400)) if left > 0 else (False, until, 0)


def exam_record(e: Exam) -> ExamRecordOut:
    final = e.status in FINAL_STATUSES
    abn = [c.final_type for c in e.cells if L.group_of(c.final_type) == "Abnormal"]
    return ExamRecordOut(
        id=e.id, patient_id=e.patient_id, patient_name=e.patient.name, date=L.date_label(e.created_at),
        date_sort=L.date_sort(e.created_at), time=L.time_label(e.created_at), cells=len(e.cells),
        result=exam_result(e), status=e.status, doctor=e.verifier.name if final and e.verifier else "-",
        model=e.model_version or "-", created_at=L.iso(e.created_at), abnormal=len(abn),
        abnormal_types=sorted(set(abn), key=L.CELL_TYPES.index))


def image_out(img: ExamImage) -> ImageOut:
    sharp = img.sharpness >= get_settings().sharpness_min
    return ImageOut(id=img.id, name=img.filename, width=img.width, height=img.height,
                    size_mb=round(img.size_bytes / 1024 / 1024, 1),
                    preview=file_url(img.exam_id, "fields", img.stored_name), status="Valid",
                    sharp=sharp, sharpness=img.sharpness, format_ok=True, size_ok=True, res_ok=True)


def field_out(img: ExamImage) -> FieldOut:
    return FieldOut(id=img.id, file=img.filename, src=file_url(img.exam_id, "fields", img.stored_name),
                    w=img.width, h=img.height)


def cell_out(c: Cell, threshold: int) -> CellResultOut:
    ev = EvaluationOut(kind=c.evaluation, to=c.corrected_to if c.evaluation == "corrected" else None,
                       note=c.eval_note or "")
    return CellResultOut(
        id=c.n, img=file_url(c.exam_id, "cells", c.view_file), predicted=c.predicted, confidence=c.confidence,
        probs=c.probs, reason=c.reason, heat=Heat(**c.heat),
        heatmap=file_url(c.exam_id, "cells", c.cam_file) if c.cam_file else None,
        crop=file_url(c.exam_id, "cells", c.crop_file), field=c.image_id, x=c.x, y=c.y, size=c.size,
        manual=c.manual, p_abnormal=round(c.p_abnormal * 100), flagged=c.flagged,
        low_confidence=c.confidence < threshold, evaluation=ev, final_type=c.final_type,
        group=L.group_of(c.predicted), final_group=L.group_of(c.final_type), locked=correction_locked(c))


def correction_locked(c: Cell) -> bool:
    """Koreksi sel sudah masuk putaran latih ulang (dataset sudah diekspor), jadi evaluasinya tidak boleh berubah."""
    corr = c.correction if c.evaluation == "corrected" else None
    return corr is not None and (corr.round_job is not None or corr.used_in_version is not None)


def apply_evaluation(cell: Cell, kind: str, to: str | None, note: str, user: User) -> bool:
    """Setuju (agree), koreksi (corrected), atau batalkan evaluasi (pending) satu sel.

    Koreksi masuk dataset feedback; koreksi yang dibatalkan ikut dihapus. Kembalikan False bila tidak ada yang berubah.
    """
    note = (note or "").strip()
    if kind == "corrected":
        if not to or to == cell.predicted:
            raise HTTPException(422, f"Sel {cell.n}: pilih jenis sel yang berbeda dari tebakan model.")
        same = cell.evaluation == "corrected" and cell.corrected_to == to and (cell.eval_note or "") == note
    elif kind == "agree":
        same = cell.evaluation == "agree" and (cell.eval_note or "") == note
    else:
        same = cell.evaluation == "pending"
    if same:
        return False
    if correction_locked(cell):
        raise HTTPException(409, f"Koreksi sel {cell.n} sudah masuk dataset latih ulang model, "
                                 "jadi evaluasinya tidak bisa diubah lagi.")
    if kind == "corrected":
        cell.evaluation, cell.corrected_to, cell.eval_note = "corrected", to, note
        if cell.correction is None:
            cell.correction = Correction(exam_id=cell.exam_id, from_type=cell.predicted, to_type=to, note=note,
                                         doctor_id=user.id)
        else:                                     # koreksi diubah: admin perlu meninjau ulang
            corr = cell.correction
            corr.to_type, corr.note, corr.doctor_id, corr.created_at = to, note, user.id, utcnow()
            corr.use, corr.reviewed, corr.doubt = True, False, None
    else:
        cell.evaluation, cell.corrected_to = kind, None
        cell.eval_note = note if kind == "agree" else ""
        cell.correction = None                    # koreksi lama (bila ada) dihapus
    cell.evaluated_by, cell.evaluated_at = (user.id, utcnow()) if kind != "pending" else (None, None)
    return True


def needs_review(c: Cell, threshold: int) -> bool:
    return c.evaluation == "pending" and (c.confidence < threshold or c.flagged)


def recompute_status(e: Exam, threshold: int) -> None:
    """Perlu ditinjau = masih ada sel ragu (keyakinan < batas, atau lolos ambang skrining) yang belum dievaluasi."""
    if e.status in FINAL_STATUSES or not e.cells:
        return
    e.status = "Perlu ditinjau" if any(needs_review(c, threshold) for c in e.cells) else "Menunggu verifikasi"


def min_confidence(e: Exam) -> int:
    return min((c.confidence for c in e.cells), default=0)


def second_guess(c: Cell) -> str:
    others = sorted(((v, t) for t, v in c.probs.items() if t != c.predicted), reverse=True)
    return f"{others[0][1]} ({others[0][0]}%)" if others else "-"
