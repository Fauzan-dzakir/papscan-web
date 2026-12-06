"""Perlengkapan tes: folder data sementara, bundle model palsu (bobot acak), akun, dan login."""
from __future__ import annotations

import json
import os
import shutil
import tempfile
from pathlib import Path

import pytest

# Nilai bawaan sebelum app diimpor (setiap tes memakai folder data sendiri lewat fixture `env`).
_BOOT = Path(tempfile.mkdtemp(prefix="papscan-test-"))
os.environ.update({
    "PAPSCAN_DATA_DIR": str(_BOOT / "data"), "PAPSCAN_MODEL_DIR": str(_BOOT / "models"),
    "PAPSCAN_FRONTEND_DIST": "", "PAPSCAN_ALLOW_DEMO": "0", "PAPSCAN_PBKDF2_ITER": "1000",
    "PAPSCAN_MIN_FEEDBACK": "2", "PAPSCAN_VERSI": "2", "PAPSCAN_TORCH_THREADS": "2",
})

from fastapi.testclient import TestClient  # noqa: E402

from app import security  # noqa: E402
from app.config import get_settings  # noqa: E402
from app.main import app  # noqa: E402

FRONTEND = Path(__file__).resolve().parents[2]
SMEAR = [FRONTEND / "src" / "assets" / "img" / f"smear-00{i}.jpg" for i in (1, 2)]
CLASSES5 = ["Superficial-Intermediate", "Parabasal", "Metaplastic", "Koilocytotic", "Dyskeratotic"]
PASSWORD = "rahasia123"
_WEIGHTS_CACHE: dict[tuple[str, int], Path] = {}


def random_weights(backbone: str = "effnet_b0", n_classes: int = 5) -> Path:
    """state_dict bobot acak (dibuat sekali per sesi tes)."""
    key = (backbone, n_classes)
    if key not in _WEIGHTS_CACHE:
        import torch
        from app.ml.predictor import build_model
        torch.manual_seed(0)
        f = _BOOT / f"w_{backbone}_{n_classes}.pt"
        torch.save(build_model(backbone, n_classes).state_dict(), f)
        _WEIGHTS_CACHE[key] = f
    return _WEIGHTS_CACHE[key]


def write_bundle(folder: Path, version: str, *, accuracy: float = 95.0, test_set_id: str = "tes-1",
                 backbones: tuple[str, ...] = ("effnet_b0",), model: str | None = None, versi: int = 2,
                 threshold: float | None = 0.4, retrain_job: str | None = None) -> Path:
    classes = CLASSES5 if versi != 3 else [c for c in CLASSES5 if c != "Metaplastic"]
    out = folder / version
    out.mkdir(parents=True, exist_ok=True)
    weights = {}
    for bb in backbones:
        shutil.copy(random_weights(bb, len(classes)), out / f"S2_{bb}_final.pt")
        weights[bb] = f"S2_{bb}_final.pt"
    model = model or (f"S2_{backbones[0]}" if len(backbones) == 1 else "S4_ensemble")
    meta = {
        "format": 1, "version": version, "model": model, "classes": classes, "versi": versi, "img_size": 224,
        "weights": weights, "cam_backbone": backbones[0], "threshold_abnormal": threshold,
        "trained_at": "1 Des 2026", "data_desc": "tes", "retrain_job": retrain_job,
        "metrics": {"accuracy": accuracy, "test_set_id": test_set_id, "n_test": 810, "correct": 780, "missed": 9,
                    "macro_f1": 0.95, "classes": classes, "matrix": [[0] * len(classes)] * len(classes),
                    "per_class": [{"type": c, "recall": 95.0} for c in classes]},
    }
    (out / "bundle.json").write_text(json.dumps(meta), encoding="utf-8")
    return out


@pytest.fixture
def env(tmp_path, monkeypatch):
    """Folder data & model kosong untuk satu tes. Kembalikan fungsi untuk mengubah env lain."""
    monkeypatch.setenv("PAPSCAN_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("PAPSCAN_MODEL_DIR", str(tmp_path / "models"))
    (tmp_path / "models").mkdir()
    get_settings.cache_clear()
    security.login_limiter._fails.clear()
    security.login_limiter._locked.clear()
    yield tmp_path
    get_settings.cache_clear()


@pytest.fixture
def model_dir(env) -> Path:
    return env / "models"


@pytest.fixture
def bundle(model_dir) -> Path:
    return write_bundle(model_dir, "v1.0", accuracy=95.0)


@pytest.fixture
def client(env):
    with TestClient(app) as c:
        yield c


def make_user(username: str, role: str, name: str | None = None, password: str = PASSWORD, active: bool = True):
    from app.db import new_session
    from app.models import User
    with new_session() as db:
        u = User(name=name or (f"dr. {username.title()}" if role == "dokter" else username.title()),
                 username=username, role=role, password_hash=security.hash_password(password), active=active)
        db.add(u)
        db.commit()
        return u.id


def login(c: TestClient, username: str, password: str = PASSWORD, **extra):
    r = c.post("/api/auth/login", json={"username": username, "password": password, **extra})
    assert r.status_code == 200, r.text
    return r.json()


@pytest.fixture
def dokter(client) -> TestClient:
    """Klien yang sudah login sebagai dokter (cookie)."""
    make_user("rina", "dokter", "dr. Rina Lestari")
    login(client, "rina")
    return client


@pytest.fixture
def admin(client) -> TestClient:
    """Klien kedua (cookie terpisah) yang login sebagai admin."""
    make_user("andi", "admin", "Andi Saputra")
    c = TestClient(app)
    login(c, "andi")
    return c


@pytest.fixture
def smear_bytes() -> bytes:
    if not SMEAR[0].is_file():
        pytest.skip("gambar contoh frontend tidak ditemukan")
    return SMEAR[0].read_bytes()


def new_exam(c: TestClient, smear: bytes, name: str = "Siti Aminah") -> tuple[str, str]:
    """Pasien baru + pemeriksaan + satu gambar. Kembalikan (exam_id, image_id)."""
    p = c.post("/api/patients", json={"name": name, "birthDate": "12/03/1988"}).json()
    e = c.post("/api/exams", json={"patientId": p["id"]}).json()
    img = c.post(f"/api/exams/{e['id']}/images", files={"file": ("smear-001.jpg", smear, "image/jpeg")}).json()
    assert img["status"] == "Valid", img
    return e["id"], img["id"]
