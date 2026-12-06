"""Alur dokter dari awal sampai laporan, lewat HTTP seperti frontend."""
from __future__ import annotations

from .conftest import new_exam


def test_alur_lengkap_dokter(bundle, dokter, smear_bytes):
    c = dokter
    assert c.get("/api/model").json()["mode"] == "model"
    exam_id, image_id = new_exam(c, smear_bytes)
    assert exam_id.startswith("PS-") and c.get(f"/api/exams/{exam_id}").json()["status"] == "Draft"

    found = c.post(f"/api/exams/{exam_id}/images/{image_id}/detect").json()
    assert len(found) >= 3 and all(f["field"] == image_id for f in found)

    picked = [{"field": image_id, "x": f["x"], "y": f["y"], "size": f["size"]} for f in found[:3]]
    picked.append({"field": image_id, "x": 43.0, "y": 46.5, "size": 8.3, "manual": True})
    r = c.post(f"/api/exams/{exam_id}/analyze", json={"cells": picked})
    assert r.status_code == 200, r.text
    res = r.json()
    assert res["modelMode"] == "model" and res["modelVersion"] == "v1.0" and len(res["results"]) == 4
    for i, cell in enumerate(res["results"], start=1):
        assert cell["id"] == i and sum(cell["probs"].values()) == 100
        assert cell["confidence"] == cell["probs"][cell["predicted"]]
        assert c.get(cell["img"]).headers["content-type"] == "image/jpeg"
        assert c.get(cell["crop"]).status_code == 200
        assert cell["reason"] and cell["evaluation"]["kind"] == "pending"
    assert res["results"][3]["manual"] is True
    ragu = any(cell["confidence"] < res["threshold"] or cell["flagged"] for cell in res["results"])
    assert res["status"] == ("Perlu ditinjau" if ragu else "Menunggu verifikasi")
    assert ragu == any(cell["lowConfidence"] or cell["flagged"] for cell in res["results"])

    # analisis ulang mengganti hasil lama (file lama dihapus)
    old_img = res["results"][0]["img"]
    res = c.post(f"/api/exams/{exam_id}/analyze", json={"cells": picked[:2]}).json()
    assert len(res["results"]) == 2 and c.get(old_img).status_code == 404

    first, second = res["results"]
    other = next(t for t in first["probs"] if t != second["predicted"])
    r = c.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "agree"})
    assert r.json()["cell"]["evaluation"]["kind"] == "agree"
    r = c.put(f"/api/exams/{exam_id}/cells/2/evaluation", json={"kind": "corrected", "to": other, "note": "inti besar"})
    body = r.json()
    assert body["cell"]["finalType"] == other and body["corrected"] == 1 and body["pending"] == 0
    assert body["examStatus"] == "Menunggu verifikasi"
    assert c.put(f"/api/exams/{exam_id}/cells/2/evaluation",
                 json={"kind": "corrected", "to": second["predicted"]}).status_code == 422

    r = c.post(f"/api/exams/{exam_id}/finalize", json={"conclusion": "NILM", "note": "kontrol 1 tahun"})
    assert r.status_code == 200, r.text
    fin = r.json()
    assert fin["status"] == "Dikoreksi" and fin["reportId"].startswith("LP-") and fin["verifiedBy"] == "dr. Rina Lestari"

    # setelah final: tidak bisa diubah, muncul di riwayat pasien
    assert c.put(f"/api/exams/{exam_id}/cells/1/evaluation", json={"kind": "pending"}).status_code == 409
    assert c.post(f"/api/exams/{exam_id}/analyze", json={"cells": picked}).status_code == 409
    detail = c.get(f"/api/exams/{exam_id}").json()
    assert detail["reportId"] == fin["reportId"] and detail["conclusion"] == "NILM"
    assert detail["patient"]["examCount"] == 1 and detail["fields"][0]["w"] > 0
    hist = c.get(f"/api/patients/{detail['patientId']}/exams").json()
    assert [h["id"] for h in hist] == [exam_id] and hist[0]["doctor"] == "dr. Rina Lestari"
    assert c.get("/api/exams").json()[0]["id"] == exam_id

    dash = c.get("/api/dashboard").json()
    assert dash["examsThisMonth"] == 1 and dash["corrections"] == 1 and len(dash["weekly"]) in (4, 5)
    rev = c.get("/api/review").json()
    assert rev["unverified"] == [] and rev["corrected"][0]["to"] == other
    assert rev["corrected"][0]["doctor"] == "dr. Rina"


def test_tanpa_model_analisis_ditolak(dokter, smear_bytes):
    exam_id, image_id = new_exam(dokter, smear_bytes)
    r = dokter.post(f"/api/exams/{exam_id}/analyze", json={"cells": [{"field": image_id, "x": 50, "y": 50, "size": 10}]})
    assert r.status_code == 503 and "Model belum terpasang" in r.json()["detail"]
    assert dokter.get("/api/health").json() == {"status": "ok", "modelLoaded": False, "demo": False}


def test_mode_demo_diberi_label(env, monkeypatch, smear_bytes):
    monkeypatch.setenv("PAPSCAN_ALLOW_DEMO", "1")
    from app.config import get_settings
    get_settings.cache_clear()
    from fastapi.testclient import TestClient
    from app.main import app
    from .conftest import login, make_user
    with TestClient(app) as c:
        make_user("rina", "dokter")
        login(c, "rina")
        exam_id, image_id = new_exam(c, smear_bytes)
        res = c.post(f"/api/exams/{exam_id}/analyze",
                     json={"cells": [{"field": image_id, "x": 50, "y": 50, "size": 10}]}).json()
        assert res["modelMode"] == "demo" and res["results"][0]["reason"].startswith("MODE DEMO")
        assert c.get("/api/health").json()["demo"] is True


def test_upload_ditolak_dan_batas(bundle, dokter, smear_bytes):
    exam_id, _ = new_exam(dokter, smear_bytes)
    r = dokter.post(f"/api/exams/{exam_id}/images", files={"file": ("a.gif", b"GIF89a", "image/gif")}).json()
    assert r["status"] == "Ditolak" and "Format tidak didukung" in r["reason"]
    r = dokter.post(f"/api/exams/{exam_id}/images", files={"file": ("a.jpg", b"xx", "image/jpeg")}).json()
    assert r["status"] == "Ditolak"
    assert len(dokter.get(f"/api/exams/{exam_id}/images").json()) == 1     # yang ditolak tidak disimpan
    other_exam, other_img = new_exam(dokter, smear_bytes, name="Dewi")
    r = dokter.post(f"/api/exams/{exam_id}/analyze", json={"cells": [{"field": other_img, "x": 50, "y": 50, "size": 10}]})
    assert r.status_code == 422                                              # gambar milik pemeriksaan lain
    r = dokter.post(f"/api/exams/{exam_id}/analyze", json={"cells": []})
    assert r.status_code == 422 and "detail" in r.json()


def test_hapus_draft(bundle, dokter, smear_bytes):
    exam_id, image_id = new_exam(dokter, smear_bytes)
    img_url = dokter.get(f"/api/exams/{exam_id}/images").json()[0]["preview"]
    assert dokter.get(img_url).status_code == 200
    assert dokter.delete(f"/api/exams/{exam_id}").json() == {"ok": True}
    assert dokter.get(f"/api/exams/{exam_id}").status_code == 404
    assert dokter.get(img_url).status_code == 404


def test_pasien_dan_nomor_rm(dokter):
    a = dokter.post("/api/patients", json={"name": "Siti", "birthDate": "12/03/1988", "phone": "0812"}).json()
    b = dokter.post("/api/patients", json={"name": "Dewi", "age": 40}).json()
    assert a["id"] == "RM-00001" and b["id"] == "RM-00002" and b["age"] == 40
    assert a["lastResult"] == "Belum diperiksa" and a["lastExam"] == "-"
    assert dokter.get("/api/patients/next-rm").json() == {"rm": "RM-00003"}
    assert dokter.post("/api/patients", json={"name": "X", "birthDate": "1988-03-12"}).status_code == 422
    r = dokter.patch(f"/api/patients/{a['id']}", json={"phone": "0899", "hadPapBefore": True}).json()
    assert r["phone"] == "0899" and r["hadPapBefore"] is True and r["name"] == "Siti"
    assert [p["id"] for p in dokter.get("/api/patients?q=dew").json()] == ["RM-00002"]
