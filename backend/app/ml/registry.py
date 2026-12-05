"""Daftar versi model dan model yang sedang aktif.

- Saat server menyala, setiap subfolder backend/models/<versi>/ yang berisi bundle.json didaftarkan.
  Versi baru berstatus "Kandidat". Bila belum ada versi Aktif, kandidat terbaru langsung diaktifkan.
- Aturan aktivasi (sama dengan frontend): kandidat hanya boleh menggantikan model aktif bila
  akurasinya LEBIH TINGGI pada test set yang SAMA. Versi arsip boleh dipulihkan (rollback) dengan konfirmasi.
- Model baru dimuat dulu sampai berhasil, baru ditukar, jadi kegagalan tidak merusak model yang sedang dipakai.
"""
from __future__ import annotations

import io
import json
import logging
import re
import shutil
import threading
import zipfile
from pathlib import Path
from typing import Any

from fastapi import HTTPException
from sqlalchemy.orm import Session

from ..config import Settings
from ..labels import abnormal_types
from ..models import Correction, ModelVersion, RetrainJob, utcnow
from .predictor import BundleError, DemoPredictor, Predictor, TorchPredictor, read_bundle

log = logging.getLogger("papscan.registry")
_SAFE_NAME = re.compile(r"^[A-Za-z0-9_.-]+$")
MAX_BUNDLE_BYTES = 2 * 1024 ** 3


def _fmt(v: float) -> str:
    return f"{v:.1f}".replace(".", ",") + "%"


class ModelManager:
    def __init__(self, settings: Settings):
        self.s = settings
        self._pred: Predictor | None = None
        self._swap = threading.Lock()
        self.error: str | None = None
        self.warning: str | None = None

    # ---------- status ----------

    def get(self) -> Predictor:
        pred = self._pred
        if pred is None:
            msg = "Model belum terpasang di server. Admin perlu memasang bundle model (lihat backend/README.md)."
            if self.error:
                msg += f" Detail: {self.error}"
            raise HTTPException(503, msg)
        return pred

    @property
    def loaded_version(self) -> str | None:
        return self._pred.version if self._pred is not None else None

    def info(self) -> dict[str, Any]:
        if self._pred is None:
            return {"mode": "none", "version": None, "error": self.error, "warning": None}
        return {**self._pred.info(), "error": self.error, "warning": self.warning}

    def _load(self, folder: Path) -> TorchPredictor:
        return TorchPredictor(folder, device=self.s.device, threads=self.s.torch_threads,
                              override=self.s.model_override)

    def _check_versi(self, pred: TorchPredictor) -> str | None:
        """Ambang skrining dihitung untuk definisi abnormal VERSI bundle. Bila berbeda dengan PAPSCAN_VERSI,
        ambang itu tidak berlaku lagi, jadi dimatikan (prediksi per kelas tetap sama)."""
        bv = pred.meta.get("versi")
        if bv not in (1, 2, 3):
            return None
        mine = set(abnormal_types(self.s.versi)) & set(pred.classes)
        theirs = set(abnormal_types(bv)) & set(pred.classes)
        if mine != theirs and pred.threshold_abnormal is not None:
            pred.threshold_abnormal = None
            return (f"Bundle {pred.version} dibuat untuk VERSI {bv}, server memakai PAPSCAN_VERSI={self.s.versi}. "
                    "Ambang skrining dimatikan; buat ulang bundle dengan --versi yang sama.")
        return None

    # ---------- sinkronisasi folder ----------

    def sync(self, db: Session) -> list[str]:
        """Daftarkan bundle baru dari folder model. Mengembalikan versi yang baru ditambahkan."""
        added = []
        self.s.model_dir.mkdir(parents=True, exist_ok=True)
        for folder in sorted(p for p in self.s.model_dir.iterdir() if p.is_dir()):
            if not (folder / "bundle.json").is_file():
                continue
            try:
                meta = read_bundle(folder)
            except BundleError as e:
                log.warning("bundle %s dilewati: %s", folder.name, e)
                continue
            if db.get(ModelVersion, meta["version"]) is None:
                db.add(self._row_from_meta(meta, folder))
                added.append(meta["version"])
                log.info("versi model baru terdaftar: %s", meta["version"])
        db.commit()
        if db.query(ModelVersion).filter_by(status="Aktif").first() is None:
            cand = db.query(ModelVersion).filter_by(status="Kandidat").order_by(ModelVersion.created_at.desc()).first()
            if cand is not None:
                cand.status, cand.activated_at = "Aktif", utcnow()
                db.commit()
                log.info("belum ada model aktif, %s diaktifkan otomatis", cand.version)
        return added

    @staticmethod
    def _row_from_meta(meta: dict[str, Any], folder: Path) -> ModelVersion:
        m = meta.get("metrics") or {}
        return ModelVersion(version=meta["version"], folder=str(folder), model_name=meta["model"],
                            trained_at=meta.get("trained_at", ""), data_desc=meta.get("data_desc", ""),
                            accuracy=float(m.get("accuracy", 0.0)), test_set_id=m.get("test_set_id", ""),
                            metrics=m, retrain_job=meta.get("retrain_job"), status="Kandidat")

    def load_active(self, db: Session) -> None:
        row = db.query(ModelVersion).filter_by(status="Aktif").first()
        pred: Predictor | None = None
        self.error = None
        self.warning = None
        if row is not None:
            try:
                pred = self._load(Path(row.folder))
                self.warning = self._check_versi(pred)
            except Exception as e:  # noqa: BLE001 - pesan ditampilkan ke admin
                self.error = f"gagal memuat {row.version}: {e}"
                log.exception("gagal memuat model %s", row.version)
        if pred is None and self.s.allow_demo_model:
            pred = DemoPredictor()
            log.warning("MODE DEMO aktif: hasil analisis acak, bukan model. Matikan dengan PAPSCAN_ALLOW_DEMO=0.")
        with self._swap:
            self._pred = pred

    # ---------- aktivasi ----------

    def activate(self, db: Session, version: str, rollback: bool = False) -> ModelVersion:
        row = db.get(ModelVersion, version)
        if row is None:
            raise HTTPException(404, f"Versi {version} tidak ditemukan.")
        active = db.query(ModelVersion).filter_by(status="Aktif").first()
        if row.status == "Aktif":
            return row
        if row.status == "Ditolak":
            raise HTTPException(409, f"{version} sudah ditolak. Latih ulang untuk membuat versi baru.")
        if row.status == "Diarsipkan" and not rollback:
            raise HTTPException(409, "Versi arsip hanya bisa dipulihkan dengan konfirmasi rollback.")
        if row.status == "Kandidat" and active is not None:
            if active.test_set_id and row.test_set_id != active.test_set_id:
                raise HTTPException(409, f"Test set {version} berbeda dari model aktif, jadi akurasinya tidak bisa dibandingkan.")
            if row.accuracy <= active.accuracy:
                raise HTTPException(409, f"Akurasi {version} ({_fmt(row.accuracy)}) tidak lebih tinggi dari "
                                         f"model aktif {active.version} ({_fmt(active.accuracy)}).")
        try:
            pred = self._load(Path(row.folder))
        except Exception as e:  # noqa: BLE001
            raise HTTPException(422, f"Bundle {version} gagal dimuat: {e}") from e
        warning = self._check_versi(pred)
        if active is not None:
            active.status = "Diarsipkan"
        row.status, row.activated_at = "Aktif", utcnow()
        if row.retrain_job:
            job = db.get(RetrainJob, row.retrain_job)
            if job is not None:
                db.query(Correction).filter(Correction.id.in_(job.correction_ids)).update(
                    {Correction.used_in_version: row.version}, synchronize_session=False)
                job.status, job.result_version = "selesai", row.version
        db.commit()
        with self._swap:
            self._pred = pred
        self.error, self.warning = None, warning
        return row

    def reject(self, db: Session, version: str) -> ModelVersion:
        row = db.get(ModelVersion, version)
        if row is None:
            raise HTTPException(404, f"Versi {version} tidak ditemukan.")
        if row.status != "Kandidat":
            raise HTTPException(409, "Hanya versi kandidat yang bisa ditolak.")
        row.status = "Ditolak"
        job = db.get(RetrainJob, row.retrain_job) if row.retrain_job else None
        if job is not None and job.status == "menunggu_model":
            job.status = "ditolak"               # koreksinya kembali ke antrean untuk putaran berikutnya
            db.query(Correction).filter(Correction.round_job == job.id, Correction.used_in_version.is_(None)).update(
                {Correction.round_job: None}, synchronize_session=False)
        db.commit()
        return row

    # ---------- unggah bundle (zip) ----------

    def install_zip(self, db: Session, data: bytes) -> ModelVersion:
        """Pasang bundle dari zip (dibuat tools/import_model.py --zip). Hanya .pt dan .json: tanpa pickle."""
        try:
            zf = zipfile.ZipFile(io.BytesIO(data))
        except zipfile.BadZipFile as e:
            raise HTTPException(400, "File bukan zip yang valid.") from e
        members = [i for i in zf.infolist() if not i.is_dir()]
        names = [Path(i.filename).name for i in members]
        if "bundle.json" not in names:
            raise HTTPException(400, "Zip harus berisi bundle.json.")
        if sum(i.file_size for i in members) > MAX_BUNDLE_BYTES:
            raise HTTPException(400, "Isi zip terlalu besar.")
        for i, name in zip(members, names):
            parts = Path(i.filename).parts
            if len(parts) > 2 or ".." in parts or not _SAFE_NAME.match(name):
                raise HTTPException(400, f"Nama file tidak diizinkan di zip: {i.filename}")
            if not name.endswith((".pt", ".json")):
                raise HTTPException(400, f"Hanya file .pt dan .json yang diterima lewat upload ({name}). "
                                         "Bundle S3 (.joblib) dipasang lewat tools/import_model.py di server.")
        meta = json.loads(zf.read(members[names.index("bundle.json")]))
        version = str(meta.get("version", ""))
        if not _SAFE_NAME.match(version):
            raise HTTPException(400, "Kolom version di bundle.json tidak valid.")
        if db.get(ModelVersion, version) is not None:
            raise HTTPException(409, f"Versi {version} sudah ada.")
        target = self.s.model_dir / version
        if target.exists():
            raise HTTPException(409, f"Folder {target.name} sudah ada di server.")
        tmp = self.s.model_dir / f".upload-{version}"
        shutil.rmtree(tmp, ignore_errors=True)
        tmp.mkdir(parents=True)
        try:
            for i, name in zip(members, names):
                (tmp / name).write_bytes(zf.read(i))
            meta = read_bundle(tmp)
            self._load(tmp)                       # pastikan bobot benar-benar bisa dimuat
            tmp.rename(target)
        except BundleError as e:
            shutil.rmtree(tmp, ignore_errors=True)
            raise HTTPException(400, f"Bundle tidak valid: {e}") from e
        except Exception as e:  # noqa: BLE001
            shutil.rmtree(tmp, ignore_errors=True)
            raise HTTPException(422, f"Bobot model gagal dimuat: {e}") from e
        row = self._row_from_meta(meta, target)
        db.add(row)
        db.commit()
        return row
