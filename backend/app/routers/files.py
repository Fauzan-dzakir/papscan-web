"""Menyajikan gambar pemeriksaan. Semua butuh login (cookie ikut terkirim otomatis saat memuat <img>).

- Dokter: gambar lapang pandang dan gambar sel.
- Admin : hanya gambar sel (crop, input model, heatmap) untuk meninjau koreksi. Gambar lapang pandang tidak.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from ..models import User
from ..security import require_any
from ..storage import resolve

router = APIRouter(prefix="/api/files", tags=["file"])
MEDIA = {".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".bmp": "image/bmp"}


@router.get("/exams/{exam_id}/{kind}/{name}")
def exam_file(exam_id: str, kind: str, name: str, user: User = Depends(require_any)):
    if user.role == "admin" and kind != "cells":
        raise HTTPException(403, "Admin hanya bisa melihat gambar sel.")
    path = resolve(exam_id, kind, name)
    if path is None or path.suffix.lower() not in MEDIA:
        raise HTTPException(404, "File tidak ditemukan.")
    return FileResponse(path, media_type=MEDIA[path.suffix.lower()],
                        headers={"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"})
