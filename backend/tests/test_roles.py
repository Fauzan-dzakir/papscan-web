"""Peran klinik: analis lab menyiapkan pemeriksaan, dokter memverifikasi, kepala klinik hanya membaca."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

from .conftest import login, make_user, new_exam


def _client(username: str, role: str, name: str) -> TestClient:
    make_user(username, role, name)
    c = TestClient(app)
    login(c, username)
    return c


def _cell(image_id: str) -> dict:
    return {"cells": [{"field": image_id, "x": 50, "y": 50, "size": 10}]}


def test_analis_menyiapkan_dokter_memverifikasi(bundle, dokter, smear_bytes):
    analis = _client("sari", "analis", "Sari Wulandari")
    exam_id, image_id = new_exam(analis, smear_bytes)
    assert analis.post(f"/api/exams/{exam_id}/images/{image_id}/detect").status_code == 200
    assert analis.post(f"/api/exams/{exam_id}/analyze", json=_cell(image_id)).status_code == 200
    # analis tidak boleh memverifikasi, memfinalisasi, atau membuka antrean review / admin
    assert analis.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "agree"}).status_code == 403
    assert analis.post(f"/api/exams/{exam_id}/finalize", json={"conclusion": "NILM"}).status_code == 403
    assert analis.get("/api/review").status_code == 403
    assert analis.get("/api/admin/users").status_code == 403
    assert analis.get("/api/dashboard").status_code == 200
    # dokter melanjutkan pemeriksaan yang disiapkan analis
    assert exam_id in [e["id"] for e in dokter.get("/api/review").json()["unverified"]]
    assert dokter.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "agree"}).status_code == 200
    assert dokter.post(f"/api/exams/{exam_id}/finalize", json={"conclusion": "NILM"}).status_code == 200


def test_kepala_klinik_hanya_membaca(bundle, dokter, smear_bytes):
    kepala = _client("hadi", "kepala", "dr. Hadi Pranoto")
    exam_id, image_id = new_exam(dokter, smear_bytes)
    dokter.post(f"/api/exams/{exam_id}/analyze", json=_cell(image_id))
    for url in ("/api/patients", "/api/exams", f"/api/exams/{exam_id}", f"/api/exams/{exam_id}/images",
                "/api/dashboard", "/api/settings", "/api/model"):
        assert kepala.get(url).status_code == 200, url
    field_url = kepala.get(f"/api/exams/{exam_id}/images").json()[0]["preview"]
    assert kepala.get(field_url).status_code == 200
    rm = kepala.get("/api/patients").json()[0]["id"]
    assert kepala.post("/api/patients", json={"name": "X", "birthDate": "01/01/1990"}).status_code == 403
    assert kepala.patch(f"/api/patients/{rm}", json={"name": "Y"}).status_code == 403
    assert kepala.get("/api/patients/next-rm").status_code == 403
    assert kepala.post("/api/exams", json={"patientId": rm}).status_code == 403
    assert kepala.post(f"/api/exams/{exam_id}/analyze", json=_cell(image_id)).status_code == 403
    assert kepala.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "agree"}).status_code == 403
    assert kepala.get("/api/review").status_code == 403
    assert kepala.get("/api/admin/users").status_code == 403


def test_login_tanpa_pilih_peran_dan_admin_membuat_peran_baru(admin):
    r = admin.post("/api/admin/users", json={"name": "Sari Wulandari", "username": "sari.w", "role": "analis"})
    assert r.status_code == 201 and r.json()["user"]["role"] == "analis"
    c = TestClient(app)
    me = login(c, "sari.w", r.json()["tempPassword"])["user"]      # tanpa kolom role: masuk sesuai peran akun
    assert me["role"] == "analis" and me["mustChangePassword"] is True
    assert admin.patch(f"/api/admin/users/{me['id']}", json={"role": "kepala"}).json()["role"] == "kepala"
    assert admin.post("/api/admin/users", json={"name": "X", "username": "x.y", "role": "perawat"}).status_code == 422
