"""Kesimpulan akhir dokter, "Setujui semua" (evaluasi massal), dan ubah hasil final dalam batas waktu."""
from __future__ import annotations

import sqlite3
from datetime import timedelta

from fastapi.testclient import TestClient

from app.main import app

from .conftest import login, make_user, new_exam

NORMAL_TYPE, ABNORMAL_TYPE = "Superficial-Intermediate", "Dyskeratotic"
ABNORMAL = {"Metaplastic", "Koilocytotic", "Dyskeratotic"}          # PAPSCAN_VERSI=2 di conftest


def _analyzed(c: TestClient, smear: bytes, n: int = 4, name: str = "Siti Aminah") -> tuple[str, list[dict]]:
    """Pemeriksaan yang sudah dianalisis (n sel). Kembalikan (exam_id, hasil sel)."""
    exam_id, image_id = new_exam(c, smear, name=name)
    boxes = [{"field": image_id, "x": 20 + 15 * i, "y": 30 + 10 * (i % 3), "size": 9} for i in range(n)]
    r = c.post(f"/api/exams/{exam_id}/analyze", json={"cells": boxes})
    assert r.status_code == 200, r.text
    return exam_id, r.json()["results"]


def _make(cell: dict, group: str) -> dict:
    """Item evaluasi supaya jenis akhir sel masuk kelompok `group` (setuju bila tebakan model sudah sesuai)."""
    if (cell["predicted"] in ABNORMAL) == (group == "Abnormal"):
        return {"n": cell["id"], "kind": "agree"}
    return {"n": cell["id"], "kind": "corrected", "to": ABNORMAL_TYPE if group == "Abnormal" else NORMAL_TYPE}


def _client(username: str, role: str, name: str) -> TestClient:
    make_user(username, role, name)
    c = TestClient(app)
    login(c, username)
    return c


def _age_exam(exam_id: str, days: float) -> None:
    """Mundurkan waktu verifikasi pemeriksaan (seolah diverifikasi `days` hari lalu)."""
    from app.db import new_session
    from app.models import Exam, utcnow
    with new_session() as db:
        e = db.get(Exam, exam_id)
        e.finalized_at = utcnow() - timedelta(days=days)
        db.commit()


def test_setujui_semua_lalu_batalkan(bundle, dokter, smear_bytes):
    exam_id, cells = _analyzed(dokter, smear_bytes)
    first = cells[0]
    other = next(t for t in first["probs"] if t != first["predicted"])
    dokter.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "corrected", "to": other})

    items = [{"n": c["id"], "kind": "agree"} for c in cells[1:]]
    r = dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": items})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["changed"] == [2, 3, 4] and body["pending"] == 0 and body["corrected"] == 1
    assert body["examStatus"] == "Menunggu verifikasi"                 # tidak ada sel ragu yang belum dievaluasi
    assert {c["evaluation"]["kind"] for c in body["cells"]} == {"agree"}
    # mengirim ulang yang sama tidak mengubah apa pun
    assert dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": items}).json()["changed"] == []

    # batalkan "Setujui semua": kembali belum dievaluasi, koreksi sel 1 tidak tersentuh
    undo = [{"n": n, "kind": "pending"} for n in body["changed"]]
    body = dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": undo}).json()
    assert body["pending"] == 3 and body["corrected"] == 1
    detail = dokter.get(f"/api/exams/{exam_id}").json()
    assert [c["evaluation"]["kind"] for c in detail["results"]] == ["corrected", "pending", "pending", "pending"]

    # satu item salah → tidak ada yang disimpan
    bad = [{"n": 2, "kind": "agree"}, {"n": 3, "kind": "corrected", "to": cells[2]["predicted"]}]
    assert dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": bad}).status_code == 422
    assert dokter.get(f"/api/exams/{exam_id}").json()["results"][1]["evaluation"]["kind"] == "pending"
    assert dokter.post(f"/api/exams/{exam_id}/evaluations",
                       json={"items": [{"n": 99, "kind": "agree"}]}).status_code == 404
    assert dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": []}).status_code == 422

    analis = _client("sari", "analis", "Sari Wulandari")
    assert analis.post(f"/api/exams/{exam_id}/evaluations", json={"items": items}).status_code == 403
    dokter.post(f"/api/exams/{exam_id}/finalize", json={})
    assert dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": items}).status_code == 409


def test_kesimpulan_dokter_bisa_berbeda_dari_hasil_sel(bundle, dokter, smear_bytes):
    exam_id, cells = _analyzed(dokter, smear_bytes)
    items = [_make(cells[0], "Abnormal")] + [_make(c, "Normal") for c in cells[1:]]
    dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": items})
    d = dokter.get(f"/api/exams/{exam_id}").json()
    assert d["cellsResult"] == "Abnormal" and d["abnormal"] == 1 and d["editable"] is False
    assert d["editableUntil"] == "-" and d["revision"] == 0

    # tanpa `result`: kesimpulan mengikuti hasil sel
    exam2, cells2 = _analyzed(dokter, smear_bytes, name="Dewi Kartika")
    dokter.post(f"/api/exams/{exam2}/evaluations", json={"items": [_make(c, "Normal") for c in cells2]})
    fin = dokter.post(f"/api/exams/{exam2}/finalize", json={"note": "kontrol 1 tahun"}).json()
    assert fin["result"] == "Normal" and fin["status"] in ("Terverifikasi", "Dikoreksi")

    # dokter menetapkan Normal walaupun satu sel abnormal
    r = dokter.post(f"/api/exams/{exam_id}/finalize", json={"result": "Normal", "note": "sel metaplastik reaktif"})
    assert r.status_code == 200, r.text
    assert r.json()["result"] == "Normal"
    d = dokter.get(f"/api/exams/{exam_id}").json()
    assert d["result"] == "Normal" and d["cellsResult"] == "Abnormal" and d["conclusion"] == ""
    first_type = cells[0]["predicted"] if cells[0]["predicted"] in ABNORMAL else ABNORMAL_TYPE
    assert d["abnormal"] == 1 and d["abnormalTypes"] == [first_type]
    assert d["editable"] is True and d["editDays"] == 30 and d["editDaysLeft"] == 30
    assert d["patient"]["lastResult"] == "Normal"
    hist = dokter.get(f"/api/patients/{d['patientId']}/exams").json()
    assert hist[0]["result"] == "Normal" and hist[0]["abnormal"] == 1


def test_ubah_hasil_final_dalam_batas_waktu(bundle, dokter, admin, smear_bytes):
    exam_id, cells = _analyzed(dokter, smear_bytes)
    agree_all = [{"n": c["id"], "kind": "agree"} for c in cells]
    dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": agree_all})
    fin = dokter.post(f"/api/exams/{exam_id}/finalize", json={"note": "awal"}).json()
    first = fin["result"]
    flipped = "Normal" if first == "Abnormal" else "Abnormal"
    assert fin["status"] == "Terverifikasi"
    before = dokter.get(f"/api/exams/{exam_id}").json()

    # tidak ada yang berbeda → bukan revisi
    same = {"result": first, "note": "awal", "items": agree_all}
    r = dokter.post(f"/api/exams/{exam_id}/revise", json=same).json()
    assert r["changed"] is False and r["revision"] == 0 and r["revisedAt"] == "-"

    # pasien kontrol: dokter mengoreksi sel 1 dan mengubah kesimpulan
    target = cells[0]
    to = NORMAL_TYPE if target["predicted"] != NORMAL_TYPE else ABNORMAL_TYPE
    change = {"n": 1, "kind": "corrected", "to": to, "note": "ditinjau ulang saat kontrol"}
    rev = {"result": flipped, "note": "diubah setelah kontrol", "items": [change]}
    r = dokter.post(f"/api/exams/{exam_id}/revise", json=rev)
    assert r.status_code == 200, r.text
    r = r.json()
    assert r["changed"] is True and r["revision"] == 1 and r["result"] == flipped and r["status"] == "Dikoreksi"
    assert r["revisedBy"] == "dr. Rina Lestari" and r["reportId"] == fin["reportId"]
    d = dokter.get(f"/api/exams/{exam_id}").json()
    assert d["result"] == flipped and d["note"] == "diubah setelah kontrol" and d["status"] == "Dikoreksi"
    assert d["finalizedAt"] == before["finalizedAt"] and d["verifiedBy"] == before["verifiedBy"]
    assert d["reportId"] == before["reportId"] and d["editable"] is True
    assert d["revision"] == 1 and d["revisedBy"] == "dr. Rina Lestari" and d["revisedAt"] != "-"
    assert d["results"][0]["evaluation"] == {"kind": "corrected", "to": to, "note": "ditinjau ulang saat kontrol"}
    # koreksi baru langsung masuk antrean tinjauan admin
    mine = lambda: [c for c in admin.get("/api/admin/corrections").json() if c["examId"] == exam_id]  # noqa: E731
    assert [(c["cell"], c["to"], c["reviewed"]) for c in mine()] == [(1, to, False)]

    # revisi kedua: kembali seperti semula → koreksi terhapus dari dataset feedback
    undo = {"result": first, "note": "awal", "items": [{"n": 1, "kind": "agree"}]}
    r = dokter.post(f"/api/exams/{exam_id}/revise", json=undo).json()
    assert r["revision"] == 2 and r["result"] == first and r["status"] == "Terverifikasi"
    assert mine() == []

    # peran lain tidak boleh mengubah hasil
    analis = _client("sari", "analis", "Sari Wulandari")
    kepala = _client("hadi", "kepala", "dr. Hadi Pranoto")
    assert analis.post(f"/api/exams/{exam_id}/revise", json=same).status_code == 403
    assert kepala.post(f"/api/exams/{exam_id}/revise", json=same).status_code == 403
    assert admin.post(f"/api/exams/{exam_id}/revise", json=same).status_code == 403
    # gambar & analisis tetap terkunci setelah final; evaluasi biasa juga (perubahan lewat /revise)
    assert dokter.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "pending"}).status_code == 409
    assert dokter.get(f"/api/exams/{exam_id}").json()["revision"] == 2


def test_batas_waktu_perubahan(bundle, dokter, smear_bytes):
    exam_id, cells = _analyzed(dokter, smear_bytes, n=2)
    draft = {"result": "Normal", "note": "x", "items": []}
    assert dokter.post(f"/api/exams/{exam_id}/revise", json=draft).status_code == 409     # belum final
    dokter.post(f"/api/exams/{exam_id}/finalize", json={"result": "Normal"})

    _age_exam(exam_id, 29.5)
    d = dokter.get(f"/api/exams/{exam_id}").json()
    assert d["editable"] is True and d["editDaysLeft"] == 1
    _age_exam(exam_id, 30.01)
    d = dokter.get(f"/api/exams/{exam_id}").json()
    assert d["editable"] is False and d["editDaysLeft"] == 0 and d["editableUntil"] != "-"
    r = dokter.post(f"/api/exams/{exam_id}/revise", json=draft)
    assert r.status_code == 409 and "sudah lewat" in r.json()["detail"]


def test_batas_waktu_bisa_diatur(env, monkeypatch, bundle, smear_bytes):
    monkeypatch.setenv("PAPSCAN_EDIT_DAYS", "0")
    from app.config import get_settings
    get_settings.cache_clear()
    with TestClient(app) as c:
        make_user("rina", "dokter", "dr. Rina Lestari")
        login(c, "rina")
        exam_id, _ = _analyzed(c, smear_bytes, n=1)
        c.post(f"/api/exams/{exam_id}/finalize", json={})
        d = c.get(f"/api/exams/{exam_id}").json()
        assert d["editable"] is False and d["editDays"] == 0
        assert c.post(f"/api/exams/{exam_id}/revise", json={"result": "Normal"}).status_code == 409


def test_koreksi_yang_sudah_dipakai_latih_ulang_terkunci(bundle, dokter, smear_bytes):
    exam_id, cells = _analyzed(dokter, smear_bytes, n=2)
    first = cells[0]
    other = next(t for t in first["probs"] if t != first["predicted"])
    dokter.post(f"/api/exams/{exam_id}/evaluations", json={"items": [
        {"n": 1, "kind": "corrected", "to": other}, {"n": 2, "kind": "agree"}]})
    dokter.post(f"/api/exams/{exam_id}/finalize", json={})

    from app.db import new_session
    from app.models import Correction
    with new_session() as db:                    # seolah sudah diekspor ke putaran latih ulang
        db.query(Correction).filter(Correction.exam_id == exam_id).update({Correction.round_job: "train-x"})
        db.commit()
    d = dokter.get(f"/api/exams/{exam_id}").json()
    assert [c["locked"] for c in d["results"]] == [True, False]
    r = dokter.post(f"/api/exams/{exam_id}/revise", json={"result": d["result"], "note": "", "items": [{"n": 1, "kind": "agree"}]})
    assert r.status_code == 409 and "latih ulang" in r.json()["detail"]
    assert dokter.get(f"/api/exams/{exam_id}").json()["results"][0]["evaluation"]["kind"] == "corrected"
    # sel lain dan kesimpulan tetap bisa diubah; sel terkunci yang dikirim apa adanya tidak dianggap berubah
    keep = {"n": 1, "kind": "corrected", "to": other}
    r = dokter.post(f"/api/exams/{exam_id}/revise", json={"result": "Abnormal", "note": "kontrol",
                                                          "items": [keep, {"n": 2, "kind": "pending"}]})
    assert r.status_code == 200 and r.json()["revision"] == 1


def test_database_lama_mendapat_kolom_baru(tmp_path):
    """Database dari versi sebelumnya (tanpa kolom revisi) diperbarui otomatis saat server menyala."""
    from app import db
    path = tmp_path / "lama.db"
    con = sqlite3.connect(path)
    con.execute("CREATE TABLE exams (id VARCHAR(16) PRIMARY KEY, year INTEGER, seq INTEGER, patient_id VARCHAR(12),"
                " created_by INTEGER, status VARCHAR(24), model_result VARCHAR(10), final_result VARCHAR(10),"
                " model_version VARCHAR(40), model_mode VARCHAR(10), conclusion VARCHAR(200), note TEXT,"
                " report_id VARCHAR(20), analysis_ms INTEGER, created_at DATETIME, analyzed_at DATETIME,"
                " finalized_at DATETIME, verified_by INTEGER)")
    con.execute("INSERT INTO exams (id, year, seq, patient_id, created_by, status, conclusion, note, created_at)"
                " VALUES ('PS-2026-0001', 2026, 1, 'RM-00001', 1, 'Terverifikasi', '', '', '2026-12-01 01:00:00')")
    con.commit()
    con.close()
    try:
        db.init_engine(f"sqlite:///{path.as_posix()}")
        db.create_tables()
        cols = [r[1] for r in sqlite3.connect(path).execute("PRAGMA table_info(exams)")]
        assert {"revised_at", "revised_by", "revision"} <= set(cols)
        assert sqlite3.connect(path).execute("SELECT revision FROM exams").fetchone() == (0,)
        assert db.upgrade_schema() == []                                    # kedua kali: tidak ada yang ditambah
    finally:
        db._engine.dispose()
