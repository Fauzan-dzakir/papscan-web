"""Admin: pengguna, pengaturan, koreksi → latih ulang → versi model baru → aktivasi."""
from __future__ import annotations

import io
import json
import zipfile

from fastapi.testclient import TestClient

from app.main import app

from .conftest import login, new_exam, write_bundle


def _zip_folder(folder) -> bytes:  # noqa: ANN001
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for f in folder.iterdir():
            zf.write(f, f"{folder.name}/{f.name}")
    return buf.getvalue()


def _corrected_exam(dokter, smear: bytes, name: str) -> str:  # noqa: ANN001
    exam_id, image_id = new_exam(dokter, smear, name=name)
    cells = [{"field": image_id, "x": x, "y": 50, "size": 10} for x in (20, 50, 80)]
    res = dokter.post(f"/api/exams/{exam_id}/analyze", json={"cells": cells}).json()
    for cell in res["results"][:2]:
        to = next(t for t in cell["probs"] if t != cell["predicted"])
        dokter.put(f"/api/exams/{exam_id}/cells/{cell['id']}/evaluation", json={"kind": "corrected", "to": to})
    assert dokter.post(f"/api/exams/{exam_id}/finalize", json={"conclusion": "LSIL"}).status_code == 200
    return exam_id


def test_koreksi_latih_ulang_dan_aktivasi(bundle, model_dir, dokter, admin, smear_bytes, tmp_path):
    # koreksi dari pemeriksaan yang belum final tidak ikut antrean
    open_exam, img = new_exam(dokter, smear_bytes, name="Belum Final")
    res = dokter.post(f"/api/exams/{open_exam}/analyze", json={"cells": [{"field": img, "x": 50, "y": 50, "size": 10}]}).json()
    to = next(t for t in res["results"][0]["probs"] if t != res["results"][0]["predicted"])
    dokter.put(f"/api/exams/{open_exam}/cells/1/evaluation", json={"kind": "corrected", "to": to})
    assert admin.get("/api/admin/corrections").json() == []

    _corrected_exam(dokter, smear_bytes, "Siti")
    corr = admin.get("/api/admin/corrections").json()
    assert len(corr) == 2 and corr[0]["rm"].startswith("RM-") and corr[0]["doctor"] == "dr. Rina"
    assert admin.get(corr[0]["img"]).status_code == 200
    assert admin.post("/api/admin/retrain").status_code == 409            # belum ditinjau

    r = admin.patch(f"/api/admin/corrections/{corr[0]['id']}", json={"doubt": "ragu"}).json()
    assert r["doubt"] == "ragu"
    summary = admin.post("/api/admin/corrections/review", json={"decisions": [{"id": corr[0]["id"], "use": False}]}).json()
    assert summary["reviewed"] == 2 and summary["used"] == 1 and summary["ready"] is False
    _corrected_exam(dokter, smear_bytes, "Dewi")
    summary = admin.post("/api/admin/corrections/review", json={"decisions": []}).json()
    assert summary["used"] == 3 and summary["ready"] is True              # PAPSCAN_MIN_FEEDBACK=2 di tes

    job = admin.post("/api/admin/retrain").json()
    assert job["count"] == 3 and job["mode"] == "colab"
    z = zipfile.ZipFile(io.BytesIO(admin.get(job["datasetUrl"]).content))
    names = z.namelist()
    assert "labels.csv" in names and "manifest.json" in names and len([n for n in names if n.startswith("cells/")]) == 3
    assert json.loads(z.read("manifest.json"))["count"] == 3
    assert dokter.get(job["datasetUrl"]).status_code == 403

    # versi baru dari Colab: akurasi lebih tinggi, test set sama → boleh diaktifkan
    v11 = write_bundle(tmp_path / "upload", "v1.1", accuracy=96.4, retrain_job=job["jobId"])
    r = admin.post("/api/admin/models/upload", files={"file": ("v1.1.zip", _zip_folder(v11), "application/zip")})
    assert r.status_code == 201, r.text
    assert r.json()["status"] == "Kandidat"
    test = admin.get("/api/admin/models/v1.1/test").json()
    assert test["canActivate"] is True and test["activeVersion"] == "v1.0" and len(test["perClass"]) == 5
    r = admin.post("/api/admin/models/v1.1/activate", json={})
    assert r.status_code == 200 and r.json()["status"] == "Aktif" and r.json()["loaded"] is True
    versions = {v["version"]: v["status"] for v in admin.get("/api/admin/models").json()}
    assert versions == {"v1.0": "Diarsipkan", "v1.1": "Aktif"}
    assert admin.get("/api/admin/corrections").json() == []               # sudah dipakai di v1.1
    assert all(c["usedInVersion"] == "v1.1" for c in admin.get("/api/admin/corrections?include_used=true").json()
               if c["use"])
    assert admin.get("/api/admin/retrain").json()[0]["status"] == "selesai"
    assert dokter.get("/api/model").json()["version"] == "v1.1"

    # akurasi lebih rendah → tidak boleh, lalu ditolak
    v12 = write_bundle(tmp_path / "upload", "v1.2", accuracy=95.1)
    admin.post("/api/admin/models/upload", files={"file": ("v1.2.zip", _zip_folder(v12), "application/zip")})
    r = admin.post("/api/admin/models/v1.2/activate", json={})
    assert r.status_code == 409 and "tidak lebih tinggi" in r.json()["detail"]
    assert admin.post("/api/admin/models/v1.2/reject").json()["status"] == "Ditolak"
    assert admin.post("/api/admin/models/v1.2/activate", json={}).status_code == 409

    # rollback ke versi arsip butuh konfirmasi
    assert admin.post("/api/admin/models/v1.0/activate", json={}).status_code == 409
    assert admin.post("/api/admin/models/v1.0/activate", json={"rollback": True}).json()["status"] == "Aktif"
    assert dokter.get("/api/model").json()["version"] == "v1.0"


def test_test_set_berbeda_tidak_bisa_dibandingkan(bundle, model_dir, admin):
    write_bundle(model_dir, "v2.0", accuracy=99.0, test_set_id="lain")
    admin.post("/api/admin/models/sync")
    r = admin.post("/api/admin/models/v2.0/activate", json={})
    assert r.status_code == 409 and "Test set" in r.json()["detail"]


def test_upload_zip_berbahaya_ditolak(bundle, admin, tmp_path):
    def zip_of(files: dict[str, bytes]) -> bytes:
        buf = io.BytesIO()
        with zipfile.ZipFile(buf, "w") as zf:
            for n, d in files.items():
                zf.writestr(n, d)
        return buf.getvalue()
    meta = json.dumps({"version": "v9"}).encode()
    for files in ({"../../evil/bundle.json": meta}, {"bundle.json": meta, "S3_x.joblib": b"x"},
                  {"a/b/bundle.json": meta}, {"tanpa.json": meta}):
        r = admin.post("/api/admin/models/upload", files={"file": ("x.zip", zip_of(files), "application/zip")})
        assert r.status_code == 400, files
    r = admin.post("/api/admin/models/upload", files={"file": ("x.zip", b"bukan zip", "application/zip")})
    assert r.status_code == 400
    bad = zip_of({"bundle.json": json.dumps({"version": "v9", "model": "S2_resnet50", "classes": ["A"],
                                             "weights": {}}).encode()})
    assert admin.post("/api/admin/models/upload", files={"file": ("x.zip", bad, "application/zip")}).status_code == 400
    assert not (tmp_path / "models" / "v9").exists() and not (tmp_path / "models" / ".upload-v9").exists()


def test_versi_bundle_beda_ambang_dimatikan(model_dir, admin):
    write_bundle(model_dir, "v1-lama", versi=1, threshold=0.2)
    admin.post("/api/admin/models/sync")
    stats = admin.get("/api/admin/stats").json()
    assert stats["model"]["thresholdAbnormal"] is None and "PAPSCAN_VERSI=2" in stats["model"]["warning"]


def test_kelola_pengguna(admin):
    r = admin.post("/api/admin/users", json={"name": "dr. Maya Anggraini", "username": "maya.a", "role": "dokter"})
    assert r.status_code == 201
    body = r.json()
    assert body["user"]["mustChangePassword"] is True and len(body["tempPassword"]) >= 8
    assert body["user"]["initials"] == "MA" and body["user"]["lastLogin"] == "Belum pernah"
    assert admin.post("/api/admin/users", json={"name": "X", "username": "maya.a", "role": "dokter",
                                                "password": "panjang123"}).status_code == 409
    assert admin.post("/api/admin/users", json={"name": "X", "username": "x.y", "role": "dokter",
                                                "password": "papscan"}).status_code == 400
    maya = TestClient(app)
    login(maya, "maya.a", body["tempPassword"])
    uid = body["user"]["id"]
    users = admin.post(f"/api/admin/users/{uid}/toggle").json()
    assert next(u for u in users if u["id"] == uid)["status"] == "Nonaktif"
    assert maya.get("/api/auth/me").status_code == 401                     # sesi langsung berakhir
    me = admin.get("/api/auth/me").json()
    assert admin.post(f"/api/admin/users/{me['id']}/toggle").status_code == 409
    assert admin.patch(f"/api/admin/users/{me['id']}", json={"role": "dokter"}).status_code == 409


def test_perkiraan_dampak_threshold(bundle, dokter, admin, smear_bytes):
    exam_id, image_id = new_exam(dokter, smear_bytes)
    cells = [{"field": image_id, "x": x, "y": 50, "size": 10} for x in (20, 50, 80)]
    res = dokter.post(f"/api/exams/{exam_id}/analyze", json={"cells": cells}).json()["results"]
    assert dokter.get("/api/settings/impact").status_code == 403
    r = admin.get("/api/settings/impact").json()
    assert r["days"] == 30 and r["total"] == 3 and len(r["byConfidence"]) == 101
    assert r["flagged"] == sum(c["flagged"] for c in res)
    assert r["flagged"] + sum(r["byConfidence"]) == 3
    for c in res:
        if not c["flagged"]:
            assert r["byConfidence"][c["confidence"]] >= 1
    assert admin.get("/api/settings/impact?days=0").json()["days"] == 1


def test_threshold_mengubah_antrean(bundle, dokter, admin, smear_bytes):
    exam_id, image_id = new_exam(dokter, smear_bytes)
    dokter.post(f"/api/exams/{exam_id}/analyze", json={"cells": [{"field": image_id, "x": 50, "y": 50, "size": 10}]})
    r = admin.put("/api/settings", json={"threshold": 99}).json()
    assert r["threshold"] == 99 and "Andi Saputra (admin)" in r["thresholdChangedAt"]
    assert r["abnormalTypes"] == ["Metaplastic", "Koilocytotic", "Dyskeratotic"]
    assert dokter.get(f"/api/exams/{exam_id}").json()["status"] == "Perlu ditinjau"
    admin.put("/api/settings", json={"threshold": 50})
    detail = dokter.get(f"/api/exams/{exam_id}").json()
    if not detail["results"][0]["flagged"] and detail["results"][0]["confidence"] >= 50:
        assert detail["status"] == "Menunggu verifikasi"
    assert admin.put("/api/settings", json={"threshold": 30}).status_code == 422
    stats = admin.get("/api/admin/stats").json()
    assert stats["examsInSystem"] == 1 and stats["images"] == 1 and stats["activeVersion"] == "v1.0"
    assert admin.get("/api/admin/active-users").json()[0]["exams"] == 1
    assert any(a["action"] == "ubah_threshold" for a in admin.get("/api/admin/audit").json())
