"""tools/import_model.py dengan struktur folder tiruan seperti hasil notebook Colab."""
from __future__ import annotations

import csv
import json
import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

import numpy as np

from app.ml.predictor import TorchPredictor

from .conftest import CLASSES5, random_weights

TOOL = Path(__file__).resolve().parents[1] / "tools" / "import_model.py"


def fake_workdir(root: Path, versi: int = 2) -> tuple[Path, np.ndarray, np.ndarray]:
    """WORK_DIR tiruan: models/, preds/, hasil_v2/tables/pilihan_model.json, metadata.csv."""
    (root / "models").mkdir(parents=True)
    (root / "preds").mkdir()
    (root / f"hasil_v{versi}" / "tables").mkdir(parents=True)
    for bb in ("effnet_b0", "resnet50"):
        shutil.copy(random_weights(bb, 5), root / "models" / f"S2_{bb}_final.pt")
    rng = np.random.default_rng(3)
    y = np.repeat(np.arange(5), 20)                       # 100 sel TEST, 20 per kelas
    probs = {}
    for name in ("S2_effnet_b0", "S2_resnet50"):
        p = rng.dirichlet(np.ones(5), size=len(y))
        p[np.arange(len(y)), y] += 1.0                    # sebagian besar benar
        probs[name] = p / p.sum(1, keepdims=True)
    probs["S4_ensemble"] = (probs["S2_effnet_b0"] + probs["S2_resnet50"]) / 2
    for name, p in probs.items():
        with (root / "preds" / f"test_{name}.csv").open("w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(["id", "label", "fold", *[f"p{i}" for i in range(5)]])
            for i, (t, row) in enumerate(zip(y, p)):
                w.writerow([f"sel_{i:03d}", t, -1, *row])
    pilihan = {"MODEL_FINAL": "S4_ensemble", "BEST_S1": "S1_svm", "BEST_S2": "S2_resnet50", "TARGET_SENS": 0.95,
               "AMBANG": {"S4_ensemble": 0.31, "S2_effnet_b0": 0.28, "S2_resnet50": 0.33, "S1_svm": 0.4}}
    (root / f"hasil_v{versi}" / "tables" / "pilihan_model.json").write_text(json.dumps(pilihan))
    with (root / "metadata.csv").open("w", newline="") as fh:
        w = csv.writer(fh)
        w.writerow(["id", "kelas"])
        for i in range(4049):
            w.writerow([f"m{i}", CLASSES5[i % 5]])
    return root, y, probs["S4_ensemble"]


def run_tool(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, str(TOOL), *args], capture_output=True, text=True, encoding="utf-8")


def test_import_s4_dan_zip(tmp_path):
    src, y, p = fake_workdir(tmp_path / "PapSmear_ML")
    out = tmp_path / "models"
    r = run_tool("--src", str(src), "--versi", "2", "--version", "v1.0", "--out", str(out), "--zip")
    assert r.returncode == 0, r.stderr
    meta = json.loads((out / "v1.0" / "bundle.json").read_text(encoding="utf-8"))
    assert meta["model"] == "S4_ensemble" and set(meta["weights"]) == {"effnet_b0", "resnet50"}
    assert meta["cam_backbone"] == "resnet50" and meta["threshold_abnormal"] == 0.31
    assert "S1_svm" not in meta["thresholds"] and meta["data_desc"] == "SIPaKMeD (4.049 sel)"
    m = meta["metrics"]
    acc = (p.argmax(1) == y).mean() * 100
    assert abs(m["accuracy"] - round(acc, 2)) < 1e-9 and m["n_test"] == 100
    assert sum(map(sum, m["matrix"])) == 100 and len(m["per_class"]) == 5
    abn_missed = int((np.isin(y, [2, 3, 4]) & np.isin(p.argmax(1), [0, 1])).sum())
    assert m["missed"] == abn_missed and len(m["test_set_id"]) == 16
    pred = TorchPredictor(out / "v1.0", device="cpu")
    assert pred.name == "S4_ensemble" and pred.threshold_abnormal == 0.31
    names = zipfile.ZipFile(out / "v1.0.zip").namelist()
    assert sorted(names) == ["v1.0/S2_effnet_b0_final.pt", "v1.0/S2_resnet50_final.pt", "v1.0/bundle.json"]


def test_import_s1_dialihkan_ke_s2_dan_paksa_model(tmp_path):
    src, _, _ = fake_workdir(tmp_path / "W")
    pil = src / "hasil_v2" / "tables" / "pilihan_model.json"
    data = json.loads(pil.read_text())
    data["MODEL_FINAL"] = "S1_svm"
    pil.write_text(json.dumps(data))
    r = run_tool("--src", str(src), "--versi", "2", "--version", "v2", "--out", str(tmp_path / "m"))
    assert r.returncode == 0, r.stderr
    assert json.loads((tmp_path / "m" / "v2" / "bundle.json").read_text())["model"] == "S2_resnet50"
    r = run_tool("--src", str(src), "--versi", "2", "--version", "v3", "--out", str(tmp_path / "m"),
                 "--model", "S2_effnet_b0", "--job", "train-1")
    assert r.returncode == 0, r.stderr
    meta = json.loads((tmp_path / "m" / "v3" / "bundle.json").read_text())
    assert list(meta["weights"]) == ["effnet_b0"] and meta["retrain_job"] == "train-1"
    r = run_tool("--src", str(src), "--versi", "2", "--version", "v3", "--out", str(tmp_path / "m"))
    assert r.returncode == 1 and "sudah ada" in r.stderr


def test_import_versi_salah_memberi_pesan_jelas(tmp_path):
    src, _, _ = fake_workdir(tmp_path / "W")
    r = run_tool("--src", str(src), "--versi", "1", "--version", "v1", "--out", str(tmp_path / "m"))
    assert r.returncode == 1 and "hasil_v1" in r.stderr
