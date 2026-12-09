"""Status server, info model aktif, dan pengaturan klinik (batas keyakinan)."""
from __future__ import annotations

from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from .. import labels as L
from ..config import get_settings
from ..db import get_db
from ..deps import get_models
from ..ml.registry import ModelManager
from ..models import Cell, Exam, ModelVersion, User, utcnow
from ..schemas import SettingsIn, SettingsOut
from ..security import require_admin, require_any
from ..services import OPEN_STATUSES, audit, get_threshold, recompute_status, set_setting, threshold_changed_label

router = APIRouter(prefix="/api", tags=["umum"])


@router.get("/health")
def health(db: Session = Depends(get_db), models: ModelManager = Depends(get_models)):
    """Untuk cek cepat apakah server hidup. Tanpa login, tanpa detail sensitif."""
    db.execute(text("SELECT 1"))
    mode = models.info().get("mode")
    return {"status": "ok", "modelLoaded": mode in ("model", "demo"), "demo": mode == "demo"}


@router.get("/model")
def active_model(db: Session = Depends(get_db), _: User = Depends(require_any),
                 models: ModelManager = Depends(get_models)):
    """Model yang dipakai analisis sekarang. `mode` = model | demo | none (frontend tampilkan banner bila demo)."""
    info = models.info()
    row = db.get(ModelVersion, info["version"]) if info.get("version") else None
    return {**info, "accuracy": row.accuracy if row else info.get("accuracy"),
            "trainedAt": row.trained_at if row else None, "data": row.data_desc if row else None,
            "versi": get_settings().versi, "threshold": get_threshold(db)}


def _settings_out(db: Session) -> SettingsOut:
    abn = L.abnormal_types()
    return SettingsOut(threshold=get_threshold(db), threshold_changed_at=threshold_changed_label(db),
                       versi=get_settings().versi, normal_types=[t for t in L.CELL_TYPES if t not in abn],
                       abnormal_types=abn, min_feedback=get_settings().min_feedback,
                       edit_days=get_settings().edit_days)


@router.get("/settings", response_model=SettingsOut)
def read_settings(db: Session = Depends(get_db), _: User = Depends(require_any)):
    return _settings_out(db)


@router.get("/settings/impact")
def threshold_impact(days: int = 30, db: Session = Depends(get_db), _: User = Depends(require_admin)):
    """Sebaran confidence sel yang dianalisis `days` hari terakhir, untuk perkiraan dampak batas confidence.

    Sel ditandai perlu ditinjau bila confidence < batas, atau bila lolos ambang skrining (`flagged`) berapa pun
    batasnya. `byConfidence[c]` = jumlah sel yang tidak flagged dengan confidence c (0–100)."""
    days = max(1, min(days, 365))
    since = utcnow() - timedelta(days=days)
    rows = (db.query(Cell.confidence, Cell.flagged).join(Exam, Exam.id == Cell.exam_id)
            .filter(Exam.analyzed_at.is_not(None), Exam.analyzed_at >= since).all())
    by_conf = [0] * 101
    flagged = 0
    for conf, flag in rows:
        if flag:
            flagged += 1
        else:
            by_conf[max(0, min(100, int(conf)))] += 1
    return {"days": days, "total": len(rows), "flagged": flagged, "byConfidence": by_conf}


@router.put("/settings", response_model=SettingsOut)
def write_settings(body: SettingsIn, db: Session = Depends(get_db), admin: User = Depends(require_admin)):
    old = get_threshold(db)
    set_setting(db, "threshold", body.threshold, by=f"{admin.name} (admin)")
    for exam in db.query(Exam).filter(Exam.status.in_(OPEN_STATUSES)):    # status antrean ikut batas baru
        recompute_status(exam, body.threshold)
    audit(db, admin, "ubah_threshold", "setting", "threshold", dari=old, ke=body.threshold)
    db.commit()
    return _settings_out(db)
