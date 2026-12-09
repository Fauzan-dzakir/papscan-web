"""Tabel database PapScan.

Ringkasan relasi:
  User 1─* Exam (dibuat oleh)        Patient 1─* Exam
  Exam 1─* ExamImage (lapang pandang) Exam 1─* Cell (sel yang dianalisis)
  Cell 1─0..1 Correction (koreksi dokter = dataset feedback)
  ModelVersion: daftar versi model; tepat satu berstatus "Aktif"
Semua waktu disimpan dalam UTC tanpa zona (naive); label tanggal dibuat di labels.py.
"""
from __future__ import annotations

from datetime import date, datetime, timezone
from typing import Any

from sqlalchemy import JSON, Boolean, Date, DateTime, Float, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .db import Base


def utcnow() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    username: Mapped[str] = mapped_column(String(60), unique=True, index=True)
    role: Mapped[str] = mapped_column(String(10))                 # dokter | analis | kepala | admin
    password_hash: Mapped[str] = mapped_column(String(255))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)   # akun baru / password direset admin
    str_number: Mapped[str | None] = mapped_column(String(40), default=None)   # No. STR dokter
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)


class SessionToken(Base):
    """Sesi login. Yang disimpan hanya hash SHA-256 token, bukan token aslinya."""
    __tablename__ = "sessions"

    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(DateTime)

    user: Mapped[User] = relationship()


class Patient(Base):
    __tablename__ = "patients"

    id: Mapped[str] = mapped_column(String(12), primary_key=True)          # RM-00231
    seq: Mapped[int] = mapped_column(Integer, unique=True)
    name: Mapped[str] = mapped_column(String(120), index=True)
    birth_date: Mapped[date | None] = mapped_column(Date, default=None)
    age_years: Mapped[int | None] = mapped_column(Integer, default=None)    # dipakai bila tanggal lahir kosong
    phone: Mapped[str] = mapped_column(String(30), default="")
    address: Mapped[str] = mapped_column(String(255), default="")
    hpht: Mapped[str] = mapped_column(String(20), default="")               # hari pertama haid terakhir (HH/BB/TTTT)
    contraception: Mapped[str] = mapped_column(String(60), default="Tidak memakai")
    had_pap_before: Mapped[bool] = mapped_column(Boolean, default=False)
    note: Mapped[str] = mapped_column(Text, default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), default=None)

    exams: Mapped[list[Exam]] = relationship(back_populates="patient")


class Exam(Base):
    """Satu pemeriksaan pap smear. Status: Draft → Perlu ditinjau / Menunggu verifikasi → Terverifikasi / Dikoreksi.

    Setelah final, dokter masih bisa mengubah evaluasi sel, kesimpulan, dan catatan selama
    `edit_days` hari sejak `finalized_at` (lihat services.edit_deadline); tiap perubahan menaikkan `revision`.
    """
    __tablename__ = "exams"
    __table_args__ = (UniqueConstraint("year", "seq"),)

    id: Mapped[str] = mapped_column(String(16), primary_key=True)          # PS-2026-0412
    year: Mapped[int] = mapped_column(Integer)
    seq: Mapped[int] = mapped_column(Integer)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"), index=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(24), default="Draft", index=True)
    model_result: Mapped[str | None] = mapped_column(String(10), default=None)   # hasil model: Normal / Abnormal
    # kesimpulan akhir dokter (Normal / Abnormal). Bawaannya mengikuti hasil sel (abnormal bila ≥ 1 sel
    # abnormal), tetapi dokter boleh menetapkan lain.
    final_result: Mapped[str | None] = mapped_column(String(10), default=None)
    model_version: Mapped[str | None] = mapped_column(String(40), default=None)
    model_mode: Mapped[str | None] = mapped_column(String(10), default=None)     # model | demo
    conclusion: Mapped[str] = mapped_column(String(200), default="")
    note: Mapped[str] = mapped_column(Text, default="")
    report_id: Mapped[str | None] = mapped_column(String(20), default=None, unique=True)
    analysis_ms: Mapped[int | None] = mapped_column(Integer, default=None)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    analyzed_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    finalized_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)     # verifikasi pertama
    verified_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), default=None)
    # perubahan setelah final (kolom baru: ditambahkan otomatis ke database lama oleh db.upgrade_schema)
    revised_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    revised_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), default=None)
    revision: Mapped[int] = mapped_column(Integer, default=0, server_default="0")

    patient: Mapped[Patient] = relationship(back_populates="exams")
    creator: Mapped[User] = relationship(foreign_keys=[created_by])
    verifier: Mapped[User | None] = relationship(foreign_keys=[verified_by])
    reviser: Mapped[User | None] = relationship(foreign_keys=[revised_by])
    images: Mapped[list[ExamImage]] = relationship(back_populates="exam", cascade="all, delete-orphan",
                                                   order_by="ExamImage.created_at")
    cells: Mapped[list[Cell]] = relationship(back_populates="exam", cascade="all, delete-orphan", order_by="Cell.n")


class ExamImage(Base):
    """Gambar lapang pandang yang diupload dokter (disimpan utuh, tanpa kompresi ulang)."""
    __tablename__ = "exam_images"

    id: Mapped[str] = mapped_column(String(32), primary_key=True)          # uuid hex
    exam_id: Mapped[str] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(255))                      # nama asli dari komputer dokter
    stored_name: Mapped[str] = mapped_column(String(64))
    width: Mapped[int] = mapped_column(Integer)
    height: Mapped[int] = mapped_column(Integer)
    size_bytes: Mapped[int] = mapped_column(Integer)
    sha256: Mapped[str] = mapped_column(String(64))
    sharpness: Mapped[float] = mapped_column(Float)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)

    exam: Mapped[Exam] = relationship(back_populates="images")


class Cell(Base):
    """Satu sel yang dipilih dokter lalu diklasifikasikan model."""
    __tablename__ = "cells"
    __table_args__ = (UniqueConstraint("exam_id", "n"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    exam_id: Mapped[str] = mapped_column(ForeignKey("exams.id", ondelete="CASCADE"), index=True)
    n: Mapped[int] = mapped_column(Integer)                                 # nomor sel di pemeriksaan (1, 2, ...)
    image_id: Mapped[str] = mapped_column(ForeignKey("exam_images.id", ondelete="CASCADE"))
    # posisi kotak seperti di frontend: pusat (x, y) dan lebar, dalam persen
    x: Mapped[float] = mapped_column(Float)
    y: Mapped[float] = mapped_column(Float)
    size: Mapped[float] = mapped_column(Float)
    manual: Mapped[bool] = mapped_column(Boolean, default=False)
    # kotak dalam piksel gambar asli (hasil konversi dari persen)
    box_left: Mapped[int] = mapped_column(Integer)
    box_top: Mapped[int] = mapped_column(Integer)
    box_side: Mapped[int] = mapped_column(Integer)
    # hasil model
    predicted: Mapped[str] = mapped_column(String(30))
    confidence: Mapped[int] = mapped_column(Integer)                        # 0–100
    probs: Mapped[dict[str, int]] = mapped_column(JSON)                     # {jenis sel: persen}
    probs_raw: Mapped[list[float]] = mapped_column(JSON)                    # probabilitas asli (urutan CELL_TYPES)
    p_abnormal: Mapped[float] = mapped_column(Float)                        # 0–1, jumlah prob. kelas abnormal
    flagged: Mapped[bool] = mapped_column(Boolean, default=False)           # lolos ambang skrining sensitivitas
    reason: Mapped[str] = mapped_column(Text)
    heat: Mapped[dict[str, float]] = mapped_column(JSON)                    # {x, y, r} dalam persen
    crop_file: Mapped[str] = mapped_column(String(80))                      # crop resolusi asli (PNG)
    view_file: Mapped[str] = mapped_column(String(80))                      # input model 224×224 (JPEG)
    cam_file: Mapped[str | None] = mapped_column(String(80), default=None)  # heatmap Grad-CAM (PNG transparan)
    model_version: Mapped[str] = mapped_column(String(40))
    # evaluasi dokter
    evaluation: Mapped[str] = mapped_column(String(10), default="pending")  # pending | agree | corrected
    corrected_to: Mapped[str | None] = mapped_column(String(30), default=None)
    eval_note: Mapped[str] = mapped_column(Text, default="")
    evaluated_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), default=None)
    evaluated_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)

    exam: Mapped[Exam] = relationship(back_populates="cells")
    image: Mapped[ExamImage] = relationship()
    correction: Mapped[Correction | None] = relationship(back_populates="cell", uselist=False,
                                                         cascade="all, delete-orphan")

    @property
    def final_type(self) -> str:
        return self.corrected_to if self.evaluation == "corrected" and self.corrected_to else self.predicted


class Correction(Base):
    """Koreksi dokter = satu baris dataset feedback untuk latih ulang."""
    __tablename__ = "corrections"

    id: Mapped[int] = mapped_column(primary_key=True)
    cell_id: Mapped[int] = mapped_column(ForeignKey("cells.id", ondelete="CASCADE"), unique=True)
    exam_id: Mapped[str] = mapped_column(String(16), index=True)
    from_type: Mapped[str] = mapped_column(String(30))
    to_type: Mapped[str] = mapped_column(String(30))
    note: Mapped[str] = mapped_column(Text, default="")
    doctor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    # tinjauan admin
    use: Mapped[bool] = mapped_column(Boolean, default=True)
    doubt: Mapped[str | None] = mapped_column(String(300), default=None)
    reviewed: Mapped[bool] = mapped_column(Boolean, default=False)
    reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), default=None)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)
    used_in_version: Mapped[str | None] = mapped_column(String(40), default=None)
    round_job: Mapped[str | None] = mapped_column(String(40), default=None, index=True)  # putaran latih ulang

    cell: Mapped[Cell] = relationship(back_populates="correction")
    doctor: Mapped[User] = relationship(foreign_keys=[doctor_id])


class ModelVersion(Base):
    __tablename__ = "model_versions"

    version: Mapped[str] = mapped_column(String(40), primary_key=True)
    folder: Mapped[str] = mapped_column(String(255))
    model_name: Mapped[str] = mapped_column(String(60))                     # S2_effnet_b0, S4_ensemble, ...
    trained_at: Mapped[str] = mapped_column(String(40), default="")
    data_desc: Mapped[str] = mapped_column(String(120), default="")
    accuracy: Mapped[float] = mapped_column(Float, default=0.0)             # persen, pada test set
    test_set_id: Mapped[str] = mapped_column(String(64), default="")
    metrics: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
    retrain_job: Mapped[str | None] = mapped_column(String(40), default=None)
    status: Mapped[str] = mapped_column(String(12), default="Kandidat")     # Kandidat | Aktif | Diarsipkan | Ditolak
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    activated_at: Mapped[datetime | None] = mapped_column(DateTime, default=None)


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(60), primary_key=True)
    value: Mapped[Any] = mapped_column(JSON)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    updated_by: Mapped[str] = mapped_column(String(120), default="")


class RetrainJob(Base):
    """Permintaan latih ulang: dataset feedback diekspor, training dilakukan di Colab (GPU)."""
    __tablename__ = "retrain_jobs"

    id: Mapped[str] = mapped_column(String(40), primary_key=True)           # train-20261205-1
    created_at: Mapped[datetime] = mapped_column(DateTime, default=utcnow)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    status: Mapped[str] = mapped_column(String(20), default="menunggu_model")   # menunggu_model | selesai | dibatalkan | ditolak
    correction_ids: Mapped[list[int]] = mapped_column(JSON, default=list)
    dataset_file: Mapped[str] = mapped_column(String(255))
    result_version: Mapped[str | None] = mapped_column(String(40), default=None)


class AuditLog(Base):
    """Jejak siapa melakukan apa (verifikasi, koreksi, aktivasi model, ...)."""
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    at: Mapped[datetime] = mapped_column(DateTime, default=utcnow, index=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), default=None)
    action: Mapped[str] = mapped_column(String(40))
    entity: Mapped[str] = mapped_column(String(30), default="")
    entity_id: Mapped[str] = mapped_column(String(40), default="")
    detail: Mapped[dict[str, Any]] = mapped_column(JSON, default=dict)
