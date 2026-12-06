"""Fitur admin: pengguna, statistik, tinjauan koreksi, latih ulang (ekspor dataset), dan versi model.

Admin tidak melihat data pasien (nama, alamat, gambar lapang pandang). Yang terlihat hanya nomor RM,
crop sel yang dikoreksi, dan label dari dokter.
"""
from __future__ import annotations

import csv
import io
import json
import secrets
import zipfile
from collections import Counter
from datetime import timedelta

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func
from sqlalchemy.orm import Session, selectinload

from .. import labels as L
from ..config import get_settings
from ..db import get_db
from ..deps import get_models
from ..ml.registry import ModelManager
from ..models import AuditLog, Correction, Exam, ExamImage, ModelVersion, RetrainJob, SessionToken, User, utcnow
from ..schemas import (ActivateIn, CorrectionOut, CorrectionPatch, ModelVersionOut, ReviewIn, UserCreatedOut, UserIn,
                       UserOut, UserPatch)
from ..security import hash_password, password_problem, require_admin
from ..services import FINAL_STATUSES, audit, user_out
from ..storage import exam_dir, file_url, folder_size_bytes
from .review import short_doctor

router = APIRouter(prefix="/api/admin", tags=["admin"])
TONES = ("green", "blue", "amber", "lime")


# ---------- pengguna ----------

def _user(db: Session, user_id: str) -> User:
    u = db.get(User, int(user_id)) if str(user_id).isdigit() else None
    if u is None:
        raise HTTPException(404, "Pengguna tidak ditemukan.")
    return u


def _username_free(db: Session, username: str, except_id: int | None = None) -> None:
    q = db.query(User).filter(func.lower(User.username) == username.lower())
    if except_id is not None:
        q = q.filter(User.id != except_id)
    if q.first():
        raise HTTPException(409, "Nama pengguna sudah dipakai.")


@router.get("/users", response_model=list[UserOut], response_model_exclude_none=True)
def list_users(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return [user_out(u) for u in db.query(User).order_by(User.id)]


@router.post("/users", response_model=UserCreatedOut, response_model_exclude_none=True, status_code=201)
def add_user(body: UserIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    _username_free(db, body.username)
    temp = None
    password = body.password
    if not password:
        password = temp = secrets.token_urlsafe(9)
    problem = password_problem(password)
    if problem:
        raise HTTPException(400, problem)
    u = User(name=body.name.strip(), username=body.username, role=body.role, password_hash=hash_password(password),
             str_number=(body.str_number or "").strip() or None, must_change_password=True)
    db.add(u)
    db.flush()
    audit(db, admin, "tambah_pengguna", "user", u.id, username=u.username, role=u.role)
    db.commit()
    return UserCreatedOut(user=user_out(u), temp_password=temp)


def _active_admins(db: Session) -> int:
    return db.query(User).filter(User.role == "admin", User.active.is_(True)).count()


@router.patch("/users/{user_id}", response_model=UserOut, response_model_exclude_none=True)
def edit_user(user_id: str, body: UserPatch, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    u = _user(db, user_id)
    data = body.model_dump(exclude_unset=True)
    if data.get("username"):
        _username_free(db, data["username"], u.id)
        u.username = data["username"]
    if data.get("name"):
        u.name = data["name"].strip()
    if "str_number" in data:
        u.str_number = (data["str_number"] or "").strip() or None
    if data.get("role") and data["role"] != u.role:
        if u.role == "admin" and u.active and _active_admins(db) <= 1:
            raise HTTPException(409, "Harus ada minimal satu admin aktif.")
        u.role = data["role"]
    if data.get("password"):
        problem = password_problem(data["password"])
        if problem:
            raise HTTPException(400, problem)
        u.password_hash = hash_password(data["password"])
        u.must_change_password = u.id != admin.id
        db.query(SessionToken).filter(SessionToken.user_id == u.id).delete()
    audit(db, admin, "ubah_pengguna", "user", u.id, kolom=sorted(k for k in data if k != "password"),
          reset_password=bool(data.get("password")))
    db.commit()
    return user_out(u)


@router.post("/users/{user_id}/toggle", response_model=list[UserOut], response_model_exclude_none=True)
def toggle_user(user_id: str, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Aktifkan / nonaktifkan akun. Mengembalikan daftar pengguna terbaru (sama seperti toggleUser di frontend)."""
    u = _user(db, user_id)
    if u.id == admin.id:
        raise HTTPException(409, "Anda tidak bisa menonaktifkan akun sendiri.")
    if u.active and u.role == "admin" and _active_admins(db) <= 1:
        raise HTTPException(409, "Harus ada minimal satu admin aktif.")
    u.active = not u.active
    if not u.active:
        db.query(SessionToken).filter(SessionToken.user_id == u.id).delete()
    audit(db, admin, "aktifkan_pengguna" if u.active else "nonaktifkan_pengguna", "user", u.id)
    db.commit()
    return [user_out(x) for x in db.query(User).order_by(User.id)]


# ---------- statistik ----------

def _pool(db: Session):
    """Antrean putaran ini: koreksi dari pemeriksaan final yang belum masuk job latih ulang mana pun."""
    return (db.query(Correction).join(Exam, Exam.id == Correction.exam_id)
            .filter(Exam.status.in_(FINAL_STATUSES), Correction.round_job.is_(None),
                    Correction.used_in_version.is_(None)))


def release_round(db: Session, job_id: str) -> None:
    """Kembalikan koreksi job yang batal/ditolak ke antrean supaya bisa dipakai di putaran berikutnya."""
    db.query(Correction).filter(Correction.round_job == job_id, Correction.used_in_version.is_(None)).update(
        {Correction.round_job: None}, synchronize_session=False)


def feedback_summary(db: Session) -> dict:
    s = get_settings()
    pool = _pool(db).options(selectinload(Correction.doctor)).all()
    reviewed = [c for c in pool if c.reviewed]
    used = [c for c in reviewed if c.use]
    by_doc = Counter(c.doctor.name for c in pool)
    return {
        "total": len(pool), "reviewed": len(reviewed), "unreviewed": len(pool) - len(reviewed),
        "used": len(used), "discarded": len(reviewed) - len(used), "doubts": sum(bool(c.doubt) for c in pool),
        "minFeedback": s.min_feedback, "ready": len(used) >= s.min_feedback,
        "byType": [{"type": t, "count": n} for t, n in Counter(c.to_type for c in pool).most_common()],
        "byDoctor": [{"name": short_doctor(name), "initials": L.initials(name), "n": n}
                     for name, n in by_doc.most_common()],
    }


@router.get("/stats")
def admin_stats(request: Request, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    s = get_settings()
    active = db.query(ModelVersion).filter_by(status="Aktif").first()
    models: ModelManager = request.app.state.models
    return {
        "storageGb": round(folder_size_bytes(s.data_dir) / 1024 ** 3, 2),
        "storageMax": s.storage_max_gb,
        "images": db.query(func.count(ExamImage.id)).scalar() or 0,
        "examsInSystem": db.query(func.count(Exam.id)).filter(Exam.status != "Draft").scalar() or 0,
        "doctors": db.query(User).filter(User.role == "dokter", User.active.is_(True)).count(),
        "activeVersion": active.version if active else None,
        "activeAccuracy": active.accuracy if active else None,
        "activeSince": L.date_label(active.activated_at) if active else "-",
        "model": models.info(),
        "feedback": feedback_summary(db),
    }


@router.get("/active-users")
def active_users(days: int = 30, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Dokter dengan pemeriksaan terbanyak dalam `days` hari terakhir."""
    since = utcnow() - timedelta(days=max(1, min(days, 365)))
    rows = (db.query(User.name, func.count(Exam.id)).join(Exam, Exam.created_by == User.id)
            .filter(Exam.status != "Draft", Exam.created_at >= since)
            .group_by(User.id).order_by(func.count(Exam.id).desc()).limit(4).all())
    return [{"name": name, "initials": L.initials(name), "exams": n, "tone": TONES[i % len(TONES)]}
            for i, (name, n) in enumerate(rows)]


@router.get("/corrections/by-type")
def corrections_by_type(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = Counter(c.to_type for c in _pool(db).all())
    return [{"type": t, "count": n} for t, n in rows.most_common()]


@router.get("/feedback")
def feedback(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return feedback_summary(db)


# ---------- koreksi ----------

def correction_out(c: Correction, rm: str) -> CorrectionOut:
    return CorrectionOut(id=str(c.id), rm=rm, cell=c.cell.n, img=file_url(c.exam_id, "cells", c.cell.view_file),
                         from_type=c.from_type, to=c.to_type, doctor=short_doctor(c.doctor.name),
                         date=L.date_label(c.created_at), note=c.note, use=c.use, doubt=c.doubt, exam_id=c.exam_id,
                         reviewed=c.reviewed, used_in_version=c.used_in_version)


@router.get("/corrections", response_model=list[CorrectionOut], response_model_exclude_none=True)
def list_corrections(include_used: bool = False, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    if include_used:
        q = (db.query(Correction).join(Exam, Exam.id == Correction.exam_id)
             .filter(Exam.status.in_(FINAL_STATUSES)))
    else:
        q = _pool(db)
    rows = (q.options(selectinload(Correction.cell), selectinload(Correction.doctor))
            .order_by(Correction.created_at.desc()).all())
    rms = dict(db.query(Exam.id, Exam.patient_id).filter(Exam.id.in_({c.exam_id for c in rows})).all())
    return [correction_out(c, rms.get(c.exam_id, "-")) for c in rows]


def _correction(db: Session, cid: str) -> Correction:
    c = db.get(Correction, int(cid)) if str(cid).isdigit() else None
    if c is None:
        raise HTTPException(404, "Koreksi tidak ditemukan.")
    return c


@router.patch("/corrections/{cid}", response_model=CorrectionOut, response_model_exclude_none=True)
def edit_correction(cid: str, body: CorrectionPatch, db: Session = Depends(get_db),
                    admin: User = Depends(require_admin)):
    c = _correction(db, cid)
    if c.used_in_version:
        raise HTTPException(409, f"Koreksi ini sudah dipakai di {c.used_in_version}.")
    data = body.model_dump(exclude_unset=True)
    if "use" in data and data["use"] is not None:
        c.use = data["use"]
    if "doubt" in data:
        c.doubt = (data["doubt"] or "").strip() or None
    audit(db, admin, "ubah_koreksi", "correction", c.id, **{k: v for k, v in data.items()})
    db.commit()
    rm = db.query(Exam.patient_id).filter(Exam.id == c.exam_id).scalar() or "-"
    return correction_out(c, rm)


@router.post("/corrections/review")
def save_review(body: ReviewIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Simpan tinjauan: koreksi yang disebut di `decisions` diberi status pakai/buang,
    lalu SEMUA koreksi di antrean ditandai sudah ditinjau (yang tidak disebut tetap 'pakai')."""
    decisions = {int(d.id): d.use for d in body.decisions if d.id.isdigit()}
    now = utcnow()
    for c in _pool(db).all():
        if c.id in decisions:
            c.use = decisions[c.id]
        c.reviewed, c.reviewed_by, c.reviewed_at = True, admin.id, now
    audit(db, admin, "tinjau_koreksi", "correction", "", dibuang=sum(not v for v in decisions.values()))
    db.commit()
    return feedback_summary(db)


# ---------- latih ulang: ekspor dataset feedback ----------

README_DATASET = """Dataset feedback PapScan ({job})
==================================

Isi:
  cells/*.png    crop sel resolusi asli dari gambar lapang pandang klinik
  labels.csv     label akhir dari dokter (kolom 'label'), tebakan model lama ('model'), catatan dokter
  manifest.json  ringkasan (jumlah per kelas, VERSI, urutan kelas)

Cara pakai di Colab (lihat backend/INTEGRASI.md bagian "Latih ulang"):
  1. Upload zip ini ke Google Drive, misalnya ke /content/drive/MyDrive/PapSmear_ML/feedback/{job}.zip
  2. Tambahkan sel-sel ini HANYA ke data latih (DEV). Jangan masukkan ke TEST set:
     TEST set harus tetap sama supaya akurasi versi baru bisa dibandingkan dengan versi aktif.
  3. Latih ulang (notebook 03) dan evaluasi (notebook 04) seperti biasa.
  4. Buat bundle dengan tools/import_model.py --job {job}, lalu unggah di halaman Manajemen Model.
"""


@router.post("/retrain")
def start_retraining(db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    """Buat job latih ulang dan zip dataset feedback. Pelatihan sendiri dijalankan di Colab (butuh GPU)."""
    s = get_settings()
    rows = (_pool(db).filter(Correction.reviewed.is_(True), Correction.use.is_(True))
            .options(selectinload(Correction.cell), selectinload(Correction.doctor)).all())
    if len(rows) < s.min_feedback:
        raise HTTPException(409, f"Butuh minimal {s.min_feedback} koreksi yang sudah ditinjau dan dipakai "
                                 f"(baru {len(rows)}). Tinjau koreksi di halaman Feedback dulu.")
    now = L.now_local()
    job_id = f"train-{now:%Y%m%d-%H%M%S}"
    s.exports_dir.mkdir(parents=True, exist_ok=True)
    zpath = s.exports_dir / f"{job_id}.zip"
    rms = dict(db.query(Exam.id, Exam.patient_id).filter(Exam.id.in_({c.exam_id for c in rows})).all())
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["file", "label", "model", "exam", "cell", "rm", "doctor", "date", "note"])
    counts: Counter[str] = Counter()
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as zf:
        for c in rows:
            src = exam_dir(c.exam_id, "cells") / c.cell.crop_file
            if not src.is_file():
                continue
            name = f"cells/{c.exam_id}_{c.cell.n:02d}.png"
            zf.write(src, name)
            w.writerow([name, c.to_type, c.from_type, c.exam_id, c.cell.n, rms.get(c.exam_id, ""),
                        c.doctor.name, L.date_label(c.created_at), c.note])
            counts[c.to_type] += 1
        zf.writestr("labels.csv", buf.getvalue())
        zf.writestr("manifest.json", json.dumps({
            "job": job_id, "created_at": now.isoformat(timespec="seconds"), "versi": s.versi,
            "classes": L.CELL_TYPES, "count": sum(counts.values()), "per_class": dict(counts),
            "note": "Tambahkan ke DEV saja. TEST set jangan diubah.",
        }, indent=2, ensure_ascii=False))
        zf.writestr("README.txt", README_DATASET.format(job=job_id))
    job = RetrainJob(id=job_id, created_by=admin.id, correction_ids=[c.id for c in rows], dataset_file=zpath.name)
    db.add(job)
    for c in _pool(db).filter(Correction.reviewed.is_(True)).all():    # yang dipakai & yang dibuang
        c.round_job = job_id
    audit(db, admin, "latih_ulang_mulai", "retrain", job_id, koreksi=len(rows))
    db.commit()
    return {"jobId": job_id, "count": sum(counts.values()), "perClass": dict(counts), "mode": "colab",
            "datasetUrl": f"/api/admin/retrain/{job_id}/dataset", "totalEpochs": None}


def _job_out(j: RetrainJob) -> dict:
    return {"jobId": j.id, "createdAt": L.datetime_label(j.created_at), "status": j.status,
            "count": len(j.correction_ids), "resultVersion": j.result_version,
            "datasetUrl": f"/api/admin/retrain/{j.id}/dataset"}


@router.get("/retrain")
def list_jobs(db: Session = Depends(get_db), _: User = Depends(require_admin)):
    return [_job_out(j) for j in db.query(RetrainJob).order_by(RetrainJob.created_at.desc())]


@router.get("/retrain/{job_id}/dataset")
def download_dataset(job_id: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    job = db.get(RetrainJob, job_id)
    path = get_settings().exports_dir / job.dataset_file if job else None
    if path is None or not path.is_file():
        raise HTTPException(404, "File dataset tidak ditemukan.")
    return FileResponse(path, media_type="application/zip", filename=path.name)


@router.post("/retrain/{job_id}/cancel")
def cancel_job(job_id: str, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    job = db.get(RetrainJob, job_id)
    if job is None:
        raise HTTPException(404, "Job tidak ditemukan.")
    if job.status != "menunggu_model":
        raise HTTPException(409, f"Job sudah {job.status}.")
    job.status = "dibatalkan"
    release_round(db, job_id)
    audit(db, admin, "latih_ulang_batal", "retrain", job_id)
    db.commit()
    return _job_out(job)


# ---------- versi model ----------

def version_out(v: ModelVersion, loaded: str | None) -> ModelVersionOut:
    m = v.metrics or {}
    return ModelVersionOut(version=v.version, trained_at=v.trained_at or L.date_label(v.created_at),
                           data=v.data_desc or "-", accuracy=v.accuracy, status=v.status, model_name=v.model_name,
                           n_test=m.get("n_test"), correct=m.get("correct"), missed=m.get("missed"),
                           macro_f1=m.get("macro_f1"), threshold_abnormal=(m.get("binary") or {}).get("threshold"),
                           activated_at=L.date_label(v.activated_at), loaded=v.version == loaded)


@router.get("/models", response_model=list[ModelVersionOut])
def list_versions(db: Session = Depends(get_db), _: User = Depends(require_admin),
                  models: ModelManager = Depends(get_models)):
    rows = db.query(ModelVersion).order_by(ModelVersion.created_at.desc()).all()
    return [version_out(v, models.loaded_version) for v in rows]


@router.post("/models/sync", response_model=list[ModelVersionOut])
def sync_versions(db: Session = Depends(get_db), admin: User = Depends(require_admin),
                  models: ModelManager = Depends(get_models)):
    """Daftarkan bundle baru yang disalin manual ke folder backend/models/."""
    added = models.sync(db)
    if models.loaded_version is None or models.info().get("mode") == "demo":
        models.load_active(db)
    audit(db, admin, "sinkron_model", "model", "", baru=added)
    db.commit()
    return list_versions(db, admin, models)


@router.post("/models/upload", response_model=ModelVersionOut, status_code=201)
def upload_version(file: UploadFile = File(...), db: Session = Depends(get_db), admin: User = Depends(require_admin),
                   models: ModelManager = Depends(get_models)):
    """Unggah bundle .zip (dari tools/import_model.py --zip). Versi baru berstatus Kandidat."""
    data = file.file.read(2 * 1024 ** 3 + 1)
    row = models.install_zip(db, data)
    audit(db, admin, "unggah_model", "model", row.version)
    db.commit()
    return version_out(row, models.loaded_version)


def _version(db: Session, version: str) -> ModelVersion:
    v = db.get(ModelVersion, version)
    if v is None:
        raise HTTPException(404, f"Versi {version} tidak ditemukan.")
    return v


@router.get("/models/{version}/test")
def test_result(version: str, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Hasil uji versi ini pada test set, dibandingkan dengan model aktif (halaman Hasil Uji)."""
    v = _version(db, version)
    active = db.query(ModelVersion).filter_by(status="Aktif").first()
    m, am = v.metrics or {}, (active.metrics if active else None) or {}
    active_recall = {p["type"]: p["recall"] for p in am.get("per_class", [])}
    per_class = [{"type": p["type"], "active": active_recall.get(p["type"]), "candidate": p["recall"]}
                 for p in m.get("per_class", [])]
    same_test = bool(active) and (not active.test_set_id or active.test_set_id == v.test_set_id)
    can, reason = True, ""
    if v.status == "Aktif":
        can, reason = False, "Versi ini sedang aktif."
    elif v.status == "Ditolak":
        can, reason = False, "Versi ini sudah ditolak."
    elif v.status == "Kandidat" and active is not None:
        if not same_test:
            can, reason = False, "Test set berbeda dari model aktif."
        elif v.accuracy <= active.accuracy:
            can, reason = False, "Akurasi tidak lebih tinggi dari model aktif."
    return {"version": v.version, "status": v.status, "accuracy": v.accuracy, "correct": m.get("correct"),
            "missed": m.get("missed"), "nTest": m.get("n_test"), "macroF1": m.get("macro_f1"),
            "classes": m.get("classes", L.CELL_TYPES), "perClass": per_class, "matrix": m.get("matrix"),
            "binary": m.get("binary"), "activeVersion": active.version if active else None,
            "activeAccuracy": active.accuracy if active else None, "activeMissed": am.get("missed"),
            "sameTestSet": same_test, "canActivate": can, "reason": reason}


@router.post("/models/{version}/activate", response_model=ModelVersionOut)
def activate_version(version: str, body: ActivateIn, db: Session = Depends(get_db),
                     admin: User = Depends(require_admin), models: ModelManager = Depends(get_models)):
    row = models.activate(db, version, rollback=body.rollback)
    audit(db, admin, "aktifkan_model", "model", version, rollback=body.rollback)
    db.commit()
    return version_out(row, models.loaded_version)


@router.post("/models/{version}/reject", response_model=ModelVersionOut)
def reject_version(version: str, db: Session = Depends(get_db), admin: User = Depends(require_admin),
                   models: ModelManager = Depends(get_models)):
    row = models.reject(db, version)
    audit(db, admin, "tolak_model", "model", version)
    db.commit()
    return version_out(row, models.loaded_version)


# ---------- jejak audit ----------

@router.get("/audit")
def audit_log(limit: int = 100, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    rows = (db.query(AuditLog, User.name).outerjoin(User, User.id == AuditLog.user_id)
            .order_by(AuditLog.id.desc()).limit(max(1, min(limit, 1000))).all())
    return [{"at": L.datetime_label(a.at), "user": name or "-", "action": a.action, "entity": a.entity,
             "entityId": a.entity_id, "detail": a.detail} for a, name in rows]
