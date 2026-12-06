"""Data pasien (khusus dokter)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Exam, Patient, User
from ..schemas import ExamRecordOut, PatientIn, PatientOut, PatientPatch
from ..security import require_klinik, require_periksa
from ..services import FINAL_STATUSES, audit, exam_record, next_rm, parse_ddmmyyyy, patient_out, patient_stats

router = APIRouter(prefix="/api/patients", tags=["pasien"])


def _birth(text: str | None):
    try:
        return parse_ddmmyyyy(text or "")
    except (ValueError, TypeError):
        raise HTTPException(422, "Tanggal lahir harus berformat HH/BB/TTTT, misalnya 12/03/1988.") from None


def _get(db: Session, rm: str) -> Patient:
    p = db.get(Patient, rm)
    if p is None:
        raise HTTPException(404, f"Pasien {rm} tidak ditemukan.")
    return p


@router.get("", response_model=list[PatientOut])
def list_patients(q: str = "", db: Session = Depends(get_db), _: User = Depends(require_klinik)):
    query = db.query(Patient)
    if q.strip():
        s = f"%{q.strip().lower()}%"
        query = query.filter(or_(func.lower(Patient.name).like(s), func.lower(Patient.id).like(s)))
    patients = query.all()
    stats = patient_stats(db, [p.id for p in patients])
    out = [patient_out(p, stats) for p in patients]
    out.sort(key=lambda p: (p.last_exam_sort, p.id), reverse=True)    # pemeriksaan terbaru di atas
    return out


@router.get("/next-rm")
def peek_next_rm(db: Session = Depends(get_db), _: User = Depends(require_periksa)):
    return {"rm": next_rm(db)[0]}


@router.post("", response_model=PatientOut, status_code=201)
def create_patient(body: PatientIn, db: Session = Depends(get_db), user: User = Depends(require_periksa)):
    rm, seq = next_rm(db)
    p = Patient(id=rm, seq=seq, name=body.name.strip(), birth_date=_birth(body.birth_date),
                age_years=body.age, phone=body.phone, address=body.address, hpht=body.hpht,
                contraception=body.contraception or "Tidak memakai", had_pap_before=body.had_pap_before,
                note=body.note, created_by=user.id)
    db.add(p)
    audit(db, user, "tambah_pasien", "patient", rm)
    db.commit()
    return patient_out(p, {})


@router.get("/{rm}", response_model=PatientOut)
def get_patient(rm: str, db: Session = Depends(get_db), _: User = Depends(require_klinik)):
    p = _get(db, rm)
    return patient_out(p, patient_stats(db, [p.id]))


@router.patch("/{rm}", response_model=PatientOut)
def update_patient(rm: str, body: PatientPatch, db: Session = Depends(get_db), user: User = Depends(require_periksa)):
    p = _get(db, rm)
    data = body.model_dump(exclude_unset=True)
    if "birth_date" in data:
        p.birth_date = _birth(data.pop("birth_date"))
    if "age" in data:
        p.age_years = data.pop("age")
    for key, value in data.items():
        if value is not None:
            setattr(p, key, value.strip() if isinstance(value, str) else value)
    audit(db, user, "ubah_pasien", "patient", rm, kolom=sorted(body.model_dump(exclude_unset=True)))
    db.commit()
    return patient_out(p, patient_stats(db, [p.id]))


@router.get("/{rm}/exams", response_model=list[ExamRecordOut])
def patient_exams(rm: str, db: Session = Depends(get_db), _: User = Depends(require_klinik)):
    """Riwayat pap smear pasien: hanya pemeriksaan final (Terverifikasi / Dikoreksi), terbaru di atas."""
    _get(db, rm)
    exams = (db.query(Exam).filter(Exam.patient_id == rm, Exam.status.in_(FINAL_STATUSES))
             .order_by(Exam.created_at.desc()).all())
    return [exam_record(e) for e in exams]
