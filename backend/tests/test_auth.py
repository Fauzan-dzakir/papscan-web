"""Login, sesi, hak akses per peran, dan perlindungan dasar."""
from __future__ import annotations

from fastapi.testclient import TestClient

from app.main import app

from .conftest import PASSWORD, login, make_user, new_exam


def test_login_salah_dan_kunci_sementara(client):
    make_user("rina", "dokter")
    for _ in range(4):
        r = client.post("/api/auth/login", json={"username": "rina", "password": "salah"})
        assert r.status_code == 401 and r.json()["detail"] == "Nama pengguna atau kata sandi salah."
    client.post("/api/auth/login", json={"username": "rina", "password": "salah"})
    r = client.post("/api/auth/login", json={"username": "rina", "password": PASSWORD})
    assert r.status_code == 429 and "Terlalu banyak percobaan" in r.json()["detail"]


def test_peran_harus_cocok_dan_akun_nonaktif(client):
    make_user("rina", "dokter")
    make_user("lama", "dokter", active=False)
    r = client.post("/api/auth/login", json={"username": "rina", "password": PASSWORD, "role": "admin"})
    assert r.status_code == 403 and "terdaftar sebagai dokter" in r.json()["detail"]
    r = client.post("/api/auth/login", json={"username": "lama", "password": PASSWORD})
    assert r.status_code == 403


def test_hak_akses_per_peran(dokter, admin):
    assert dokter.get("/api/admin/users").status_code == 403
    assert admin.get("/api/patients").status_code == 403
    assert admin.get("/api/exams").status_code == 403
    assert admin.get("/api/dashboard").status_code == 403
    assert admin.get("/api/settings").status_code == 200
    assert dokter.put("/api/settings", json={"threshold": 80}).status_code == 403
    anon = TestClient(app)
    assert anon.get("/api/patients").status_code == 401
    assert anon.get("/api/files/exams/PS-2026-0001/cells/x.png").status_code == 401


def test_admin_hanya_lihat_gambar_sel(bundle, dokter, admin, smear_bytes):
    exam_id, image_id = new_exam(dokter, smear_bytes)
    field_url = dokter.get(f"/api/exams/{exam_id}/images").json()[0]["preview"]
    res = dokter.post(f"/api/exams/{exam_id}/analyze",
                      json={"cells": [{"field": image_id, "x": 50, "y": 50, "size": 10}]}).json()
    assert admin.get(field_url).status_code == 403
    assert admin.get(res["results"][0]["crop"]).status_code == 200
    assert dokter.get(field_url).status_code == 200
    assert dokter.get(f"/api/files/exams/{exam_id}/fields/..%2F..%2Fpapscan.db").status_code == 404


def test_logout_dan_token_bearer(client):
    make_user("rina", "dokter")
    data = login(client, "rina", want_token=True)
    assert data["token"] and data["user"]["role"] == "dokter" and data["user"]["initials"] == "R"
    assert client.get("/api/auth/me").status_code == 200
    other = TestClient(app)
    assert other.get("/api/auth/me", headers={"Authorization": f"Bearer {data['token']}"}).status_code == 200
    client.post("/api/auth/logout")
    assert client.get("/api/auth/me").status_code == 401
    assert other.get("/api/auth/me", headers={"Authorization": f"Bearer {data['token']}"}).status_code == 401


def test_ganti_password_mengeluarkan_sesi_lain(client):
    make_user("rina", "dokter")
    login(client, "rina")
    other = TestClient(app)
    login(other, "rina")
    assert client.post("/api/auth/password", json={"old": "salah", "new": "barubaru1"}).status_code == 400
    assert client.post("/api/auth/password", json={"old": PASSWORD, "new": "pendek"}).status_code == 400
    assert client.post("/api/auth/password", json={"old": PASSWORD, "new": "barubaru1"}).json() == {"ok": True}
    assert client.get("/api/auth/me").status_code == 200
    assert other.get("/api/auth/me").status_code == 401
    login(TestClient(app), "rina", "barubaru1")


def test_permintaan_dari_situs_lain_ditolak(dokter):
    r = dokter.post("/api/patients", json={"name": "X"}, headers={"Origin": "https://jahat.example"})
    assert r.status_code == 403
    r = dokter.post("/api/patients", json={"name": "X"}, headers={"Origin": "http://localhost:5173"})
    assert r.status_code == 201
    r = dokter.post("/api/patients", json={"name": "Y"}, headers={"Origin": "http://testserver"})
    assert r.status_code == 201
    r = dokter.get("/api/patients")
    assert r.headers["cache-control"] == "no-store" and r.headers["x-content-type-options"] == "nosniff"


def test_profil_sendiri(dokter):
    r = dokter.patch("/api/auth/me", json={"name": "dr. Rina L.", "str": "1234"}).json()
    assert r["name"] == "dr. Rina L." and r["str"] == "1234"
