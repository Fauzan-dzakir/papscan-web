"""Alur pemeriksaan dokter: buat → upload gambar → deteksi sel → analisis model → evaluasi → finalisasi.

Setelah final, dokter masih bisa mengubah hasil (evaluasi sel, kesimpulan, catatan) lewat /revise selama
batas waktu perubahan (PAPSCAN_EDIT_DAYS, bawaan 30 hari sejak diverifikasi).
"""
from __future__ import annotations

import hashlib
import time
import uuid
from collections import Counter

import numpy as np
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from PIL import Image
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from .. import labels as L
from ..config import get_settings
from ..db import get_db
from ..deps import ensure_editable, ensure_revisable, get_exam, get_models
from ..ml.detector import detect_cells
from ..ml.explain import cam_is_flat, heat_summary, reason_text, render_heatmap, round_percent
from ..ml.preprocess import box_from_percent, crop_cell, pad_resize
from ..ml.quality import check_upload
from ..ml.registry import ModelManager
from ..models import Cell, Exam, ExamImage, ModelVersion, Patient, User, utcnow
from ..schemas import (AnalyzeIn, AnalyzeOut, BulkEvaluationIn, BulkEvaluationOut, DetectedCellOut, EvaluationIn,
                       EvaluationItemIn, EvaluationResultOut, ExamCreateIn, ExamDetailOut, ExamRecordOut, FinalizeIn,
                       FinalizeOut, ImageOut, ReviseIn, ReviseOut)
from ..security import require_dokter, require_klinik, require_periksa
from ..services import (apply_evaluation, audit, cell_out, cells_result, edit_window, exam_record, field_out,
                        get_threshold, image_out, needs_review, next_exam_id, next_report_id, patient_out,
                        patient_stats, recompute_status)
from ..storage import exam_dir, remove_exam_files, remove_file

router = APIRouter(prefix="/api/exams", tags=["pemeriksaan"])
MAX_IMAGES = 20


def _commit_with_retry(db: Session, assign) -> None:  # noqa: ANN001
    """Nomor urut (PS-…, LP-…) bisa bentrok bila dua dokter menyimpan bersamaan: ulangi sampai 3 kali."""
    for attempt in range(3):
        assign()
        try:
            db.commit()
            return
        except IntegrityError:
            db.rollback()
            if attempt == 2:
                raise HTTPException(409, "Gagal membuat nomor urut, silakan coba lagi.") from None


# ---------- daftar & detail ----------

@router.get("", response_model=list[ExamRecordOut])
def list_exams(status: str | None = None, patient: str | None = None, mine: bool = False, limit: int = 500,
               db: Session = Depends(get_db), user: User = Depends(require_klinik)):
    """Riwayat pemeriksaan (tanpa Draft), terbaru di atas."""
    q = db.query(Exam).filter(Exam.status != "Draft")
    if status:
        q = q.filter(Exam.status == status)
    if patient:
        q = q.filter(Exam.patient_id == patient)
    if mine:
        q = q.filter(Exam.created_by == user.id)
    return [exam_record(e) for e in q.order_by(Exam.created_at.desc()).limit(min(limit, 2000))]


@router.post("", response_model=ExamRecordOut, status_code=201)
def create_exam(body: ExamCreateIn, db: Session = Depends(get_db), user: User = Depends(require_periksa)):
    """Mulai pemeriksaan baru (status Draft) untuk pasien yang dipilih. Dipanggil sebelum upload gambar."""
    if db.get(Patient, body.patient_id) is None:
        raise HTTPException(404, f"Pasien {body.patient_id} tidak ditemukan.")
    exam = Exam(patient_id=body.patient_id, created_by=user.id, status="Draft")

    def assign():
        exam.id, exam.year, exam.seq = next_exam_id(db)
        db.add(exam)
        audit(db, user, "buat_pemeriksaan", "exam", exam.id)

    _commit_with_retry(db, assign)
    return exam_record(exam)


@router.get("/{exam_id}", response_model=ExamDetailOut)
def exam_detail(exam_id: str, db: Session = Depends(get_db), _: User = Depends(require_klinik)):
    e = get_exam(db, exam_id)
    thr = get_threshold(db)
    mv = db.get(ModelVersion, e.model_version) if e.model_version else None
    editable, until, days_left = edit_window(e)
    return ExamDetailOut(
        **exam_record(e).model_dump(),
        patient=patient_out(e.patient, patient_stats(db, [e.patient_id])),
        fields=[field_out(im) for im in e.images], images=[image_out(im) for im in e.images],
        results=[cell_out(c, thr) for c in e.cells], conclusion=e.conclusion, note=e.note, report_id=e.report_id,
        analyzed_at=L.datetime_label(e.analyzed_at), finalized_at=L.datetime_label(e.finalized_at),
        saved_at=L.datetime_label(e.finalized_at),
        analysis_seconds=round(e.analysis_ms / 1000, 1) if e.analysis_ms is not None else None,
        threshold=thr, model_mode=e.model_mode, model_accuracy=mv.accuracy if mv else None,
        verified_by=e.verifier.name if e.verifier else None, cells_result=cells_result(e), editable=editable,
        editable_until=L.datetime_label(until), edit_days_left=days_left, edit_days=get_settings().edit_days,
        revised_at=L.datetime_label(e.revised_at), revised_by=e.reviser.name if e.reviser else None,
        revision=e.revision or 0)


@router.delete("/{exam_id}")
def delete_draft(exam_id: str, db: Session = Depends(get_db), user: User = Depends(require_periksa)):
    """Batalkan pemeriksaan yang belum dianalisis (Draft) beserta gambarnya."""
    e = get_exam(db, exam_id)
    if e.status != "Draft":
        raise HTTPException(409, "Hanya pemeriksaan Draft (belum dianalisis) yang bisa dihapus.")
    db.delete(e)
    audit(db, user, "hapus_draft", "exam", exam_id)
    db.commit()
    remove_exam_files(exam_id)
    return {"ok": True}


# ---------- gambar lapang pandang ----------

@router.get("/{exam_id}/images", response_model=list[ImageOut], response_model_exclude_none=True)
def list_images(exam_id: str, db: Session = Depends(get_db), _: User = Depends(require_klinik)):
    return [image_out(im) for im in get_exam(db, exam_id).images]


@router.post("/{exam_id}/images", response_model=ImageOut, response_model_exclude_none=True)
def upload_image(exam_id: str, file: UploadFile = File(...), db: Session = Depends(get_db),
                 user: User = Depends(require_periksa)):
    """Upload satu gambar. File yang gagal dicek dikembalikan berstatus "Ditolak" dan tidak disimpan."""
    s = get_settings()
    exam = get_exam(db, exam_id)
    ensure_editable(exam)
    if len(exam.images) >= MAX_IMAGES:
        raise HTTPException(409, f"Maksimal {MAX_IMAGES} gambar per pemeriksaan.")
    name = (file.filename or "gambar").replace("\\", "/").rsplit("/", 1)[-1][:200]
    data = file.file.read(s.max_upload_mb * 1024 * 1024 + 1)
    chk = check_upload(name, data, max_mb=s.max_upload_mb, min_side=s.min_side_px, sharp_min=s.sharpness_min)
    if not chk.valid:
        return ImageOut(id=uuid.uuid4().hex, name=name, width=chk.width, height=chk.height,
                        size_mb=round(len(data) / 1024 / 1024, 1), status="Ditolak", reason=chk.reason,
                        sharp=chk.sharp, format_ok=chk.format_ok, size_ok=chk.size_ok, res_ok=chk.res_ok)
    image_id = uuid.uuid4().hex
    ext = name.rsplit(".", 1)[-1].lower().replace("jpeg", "jpg")
    stored = f"{image_id}.{ext}"
    (exam_dir(exam.id, "fields") / stored).write_bytes(data)      # simpan file asli apa adanya
    img = ExamImage(id=image_id, exam_id=exam.id, filename=name, stored_name=stored, width=chk.width,
                    height=chk.height, size_bytes=len(data), sha256=hashlib.sha256(data).hexdigest(),
                    sharpness=chk.sharpness)
    db.add(img)
    audit(db, user, "upload_gambar", "exam", exam.id, file=name)
    db.commit()
    return image_out(img)


@router.delete("/{exam_id}/images/{image_id}")
def delete_image(exam_id: str, image_id: str, db: Session = Depends(get_db), user: User = Depends(require_periksa)):
    exam = get_exam(db, exam_id)
    ensure_editable(exam)
    img = next((im for im in exam.images if im.id == image_id), None)
    if img is None:
        raise HTTPException(404, "Gambar tidak ditemukan.")
    if any(c.image_id == image_id for c in exam.cells):
        raise HTTPException(409, "Gambar ini dipakai hasil analisis. Analisis ulang tanpa gambar ini dulu.")
    exam.images.remove(img)
    db.commit()
    remove_file(exam.id, "fields", img.stored_name)
    return {"ok": True}


def _open_image(exam: Exam, img: ExamImage) -> Image.Image:
    with Image.open(exam_dir(exam.id, "fields") / img.stored_name) as f:
        return f.convert("RGB")


@router.post("/{exam_id}/images/{image_id}/detect", response_model=list[DetectedCellOut])
def detect(exam_id: str, image_id: str, start: int = 1, max_cells: int = 30, db: Session = Depends(get_db),
           _: User = Depends(require_periksa)):
    """Usulan kotak sel otomatis (pengolahan citra klasik). `start` = id pertama yang dipakai."""
    exam = get_exam(db, exam_id)
    img = next((im for im in exam.images if im.id == image_id), None)
    if img is None:
        raise HTTPException(404, "Gambar tidak ditemukan.")
    found = detect_cells(_open_image(exam, img), max_cells=max(1, min(max_cells, 60)))
    return [DetectedCellOut(id=start + i, field=image_id, x=c["x"], y=c["y"], size=c["size"], score=c["score"])
            for i, c in enumerate(found)]


# ---------- analisis model ----------

@router.post("/{exam_id}/analyze", response_model=AnalyzeOut)
def analyze(exam_id: str, body: AnalyzeIn, db: Session = Depends(get_db), user: User = Depends(require_periksa),
            models: ModelManager = Depends(get_models)):
    """Crop setiap kotak dari gambar asli → preprocessing notebook → model → Grad-CAM. Hasil lama diganti."""
    s = get_settings()
    exam = get_exam(db, exam_id)
    ensure_editable(exam)
    if len(body.cells) > s.max_cells:
        raise HTTPException(422, f"Maksimal {s.max_cells} sel per analisis.")
    images = {im.id: im for im in exam.images}
    unknown = {c.field for c in body.cells} - images.keys()
    if unknown:
        raise HTTPException(422, "Ada sel yang merujuk gambar di luar pemeriksaan ini. Upload ulang gambarnya.")
    predictor = models.get()

    opened = {fid: _open_image(exam, images[fid]) for fid in {c.field for c in body.cells}}
    boxes, crops = [], []
    for c in body.cells:
        im = opened[c.field]
        box = box_from_percent(im.width, im.height, c.x, c.y, c.size)
        boxes.append(box)
        crops.append(crop_cell(im, box))
    inputs = [pad_resize(cr) for cr in crops]
    t0 = time.perf_counter()
    preds = []
    for i in range(0, len(inputs), 16):          # batch kecil supaya memori tetap aman di CPU
        preds.extend(predictor.predict(inputs[i:i + 16]))
    ms = int((time.perf_counter() - t0) * 1000)

    for old in list(exam.cells):                  # analisis ulang: hapus hasil & file lama
        for f in (old.crop_file, old.view_file, old.cam_file):
            remove_file(exam.id, "cells", f)
    exam.cells.clear()
    db.flush()

    threshold = get_threshold(db)
    abn_types = L.abnormal_types()
    folder = exam_dir(exam.id, "cells")
    for n, (c, box, crop, inp, p) in enumerate(zip(body.cells, boxes, crops, inputs, preds), start=1):
        pct = round_percent(p.probs)
        probs = dict(zip(L.CELL_TYPES, pct))
        predicted = L.CELL_TYPES[int(np.argmax(p.probs))]
        p_abn = float(sum(p.probs[L.CELL_TYPES.index(t)] for t in abn_types))
        thr_abn = predictor.threshold_abnormal
        flagged = thr_abn is not None and L.group_of(predicted) == "Normal" and p_abn >= thr_abn
        flat = cam_is_flat(p.cam)
        heat = heat_summary(p.cam)
        tag = f"{n:02d}_{uuid.uuid4().hex[:10]}"
        crop.save(folder / f"{tag}_crop.png")
        inp.save(folder / f"{tag}_view.jpg", quality=92)
        cam_file = None
        if not flat:
            cam_file = f"{tag}_cam.png"
            render_heatmap(p.cam).save(folder / cam_file)
        reason = reason_text(probs_pct=pct, predicted=predicted, threshold=threshold, heat=heat, cam_flat=flat,
                             p_abnormal=p_abn, threshold_abnormal=thr_abn, flagged=flagged,
                             demo=predictor.mode == "demo")
        exam.cells.append(Cell(
            n=n, image_id=c.field, x=c.x, y=c.y, size=c.size, manual=c.manual, box_left=box[0], box_top=box[1],
            box_side=box[2], predicted=predicted, confidence=probs[predicted], probs=probs,
            probs_raw=[round(float(v), 6) for v in p.probs], p_abnormal=round(p_abn, 6), flagged=flagged,
            reason=reason, heat=heat, crop_file=f"{tag}_crop.png", view_file=f"{tag}_view.jpg", cam_file=cam_file,
            model_version=predictor.version, evaluation="pending", eval_note=""))   # isi eksplisit: dipakai sebelum flush
    exam.model_result = L.exam_group([c.predicted for c in exam.cells])
    exam.final_result = None
    exam.model_version, exam.model_mode = predictor.version, predictor.mode
    exam.analyzed_at, exam.analysis_ms = utcnow(), ms
    exam.status = "Menunggu verifikasi"
    db.flush()
    recompute_status(exam, threshold)
    audit(db, user, "analisis", "exam", exam.id, sel=len(exam.cells), model=predictor.version, mode=predictor.mode)
    db.commit()
    return AnalyzeOut(exam_id=exam.id, status=exam.status, result=exam.model_result, model_version=predictor.version,
                      model_mode=predictor.mode, model_name=predictor.name, threshold=threshold,
                      threshold_abnormal=predictor.threshold_abnormal, analysis_ms=ms,
                      results=[cell_out(c, threshold) for c in exam.cells])


# ---------- evaluasi dokter ----------

def _cells_by_n(exam: Exam, items: list[EvaluationItemIn]) -> tuple[dict[int, Cell], dict[int, EvaluationItemIn]]:
    """Sel pemeriksaan per nomor + item evaluasi per nomor (nomor yang sama dua kali: yang terakhir dipakai)."""
    cells = {c.n: c for c in exam.cells}
    by_n = {it.n: it for it in items}
    missing = sorted(by_n.keys() - cells.keys())
    if missing:
        raise HTTPException(404, f"Sel {', '.join(map(str, missing))} tidak ditemukan di {exam.id}.")
    return cells, by_n


def _final_status(exam: Exam) -> str:
    return "Dikoreksi" if any(c.evaluation == "corrected" for c in exam.cells) else "Terverifikasi"


@router.put("/{exam_id}/cells/{n}/evaluation", response_model=EvaluationResultOut)
def evaluate(exam_id: str, n: int, body: EvaluationIn, db: Session = Depends(get_db),
             user: User = Depends(require_dokter)):
    """Setuju (agree), koreksi (corrected), atau batalkan evaluasi (pending) untuk satu sel."""
    exam = get_exam(db, exam_id)
    ensure_editable(exam)
    cell = next((c for c in exam.cells if c.n == n), None)
    if cell is None:
        raise HTTPException(404, f"Sel {n} tidak ditemukan di {exam_id}.")
    changed = apply_evaluation(cell, body.kind, body.to, body.note, user)
    threshold = get_threshold(db)
    recompute_status(exam, threshold)
    if changed:
        audit(db, user, f"evaluasi_{body.kind}", "cell", f"{exam.id}#{n}", ke=body.to)
    db.commit()
    return EvaluationResultOut(cell=cell_out(cell, threshold), exam_status=exam.status,
                               pending=sum(c.evaluation == "pending" for c in exam.cells),
                               corrected=sum(c.evaluation == "corrected" for c in exam.cells))


@router.post("/{exam_id}/evaluations", response_model=BulkEvaluationOut)
def evaluate_many(exam_id: str, body: BulkEvaluationIn, db: Session = Depends(get_db),
                  user: User = Depends(require_dokter)):
    """Evaluasi beberapa sel sekaligus, mis. "Setujui semua" (atau membatalkannya). Semua tersimpan atau tidak sama sekali."""
    exam = get_exam(db, exam_id)
    ensure_editable(exam)
    cells, items = _cells_by_n(exam, body.items)
    changed = [n for n, it in sorted(items.items()) if apply_evaluation(cells[n], it.kind, it.to, it.note, user)]
    threshold = get_threshold(db)
    recompute_status(exam, threshold)
    if changed:
        audit(db, user, "evaluasi_massal", "exam", exam.id, sel=changed,
              jenis=dict(Counter(items[n].kind for n in changed)))
    db.commit()
    return BulkEvaluationOut(cells=[cell_out(cells[n], threshold) for n in changed], changed=changed,
                             exam_status=exam.status, pending=sum(c.evaluation == "pending" for c in exam.cells),
                             corrected=sum(c.evaluation == "corrected" for c in exam.cells))


@router.post("/{exam_id}/finalize", response_model=FinalizeOut)
def finalize(exam_id: str, body: FinalizeIn, db: Session = Depends(get_db), user: User = Depends(require_dokter)):
    """Simpan kesimpulan dokter (Normal / Abnormal; bawaannya mengikuti hasil sel). Status jadi Dikoreksi (ada
    koreksi) atau Terverifikasi; koreksi masuk dataset feedback."""
    exam = get_exam(db, exam_id)
    ensure_editable(exam)
    if not exam.cells:
        raise HTTPException(409, "Belum ada hasil analisis untuk diverifikasi.")
    threshold = get_threshold(db)
    pending_review = sum(needs_review(c, threshold) for c in exam.cells)
    by_cells = cells_result(exam)
    exam.final_result = body.result or by_cells
    exam.status = _final_status(exam)
    exam.conclusion, exam.note = body.conclusion.strip(), body.note.strip()
    exam.verified_by, exam.finalized_at = user.id, utcnow()

    def assign():
        exam.report_id = next_report_id(db)
        audit(db, user, "finalisasi", "exam", exam.id, status=exam.status, hasil=exam.final_result,
              hasil_sel=by_cells, sel_ragu_belum_dievaluasi=pending_review)

    _commit_with_retry(db, assign)
    return FinalizeOut(ok=True, exam_id=exam.id, report_id=exam.report_id, status=exam.status,
                       result=exam.final_result, saved_at=L.datetime_label(exam.finalized_at), verified_by=user.name)


@router.post("/{exam_id}/revise", response_model=ReviseOut)
def revise(exam_id: str, body: ReviseIn, db: Session = Depends(get_db), user: User = Depends(require_dokter)):
    """Ubah hasil yang sudah final (evaluasi sel, kesimpulan, catatan) selama batas waktu perubahan.

    Semua perubahan disimpan sekaligus sebagai satu revisi; nomor laporan dan waktu verifikasi pertama tetap.
    """
    exam = get_exam(db, exam_id)
    ensure_revisable(exam)
    cells, items = _cells_by_n(exam, body.items)
    changed_cells = [n for n, it in sorted(items.items())
                     if apply_evaluation(cells[n], it.kind, it.to, it.note, user)]
    note, conclusion = body.note.strip(), body.conclusion.strip()
    old_result = exam.final_result
    note_changed = note != (exam.note or "")
    changed = bool(changed_cells) or body.result != old_result or note_changed or conclusion != (exam.conclusion or "")
    if changed:
        exam.final_result, exam.note, exam.conclusion = body.result, note, conclusion
        exam.status = _final_status(exam)
        exam.revised_at, exam.revised_by = utcnow(), user.id
        exam.revision = (exam.revision or 0) + 1
        audit(db, user, "ubah_hasil", "exam", exam.id, revisi=exam.revision, sel=changed_cells,
              hasil=[old_result, body.result] if body.result != old_result else None, catatan_diubah=note_changed,
              hasil_sel=cells_result(exam))
        db.commit()
    return ReviseOut(ok=True, exam_id=exam.id, report_id=exam.report_id or "-", status=exam.status,
                     result=exam.final_result, saved_at=L.datetime_label(exam.finalized_at),
                     verified_by=exam.verifier.name if exam.verifier else "-", changed=changed,
                     revision=exam.revision or 0, revised_at=L.datetime_label(exam.revised_at),
                     revised_by=user.name if changed else (exam.reviser.name if exam.reviser else None))
