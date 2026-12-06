"""Buat bundle model PapScan dari hasil notebook Colab (03 training + 04 evaluasi).

Bisa dijalankan di Colab (setelah notebook 04 selesai) atau di komputer server setelah folder
PapSmear_ML diunduh dari Google Drive. Tidak butuh kode backend lain: cukup numpy, pandas tidak perlu.

Contoh (di Colab):
    !python import_model.py --src /content/drive/MyDrive/PapSmear_ML --versi 2 --version v1.0 --zip
Contoh (di server, folder Drive sudah diunduh):
    python tools/import_model.py --src "D:/unduhan/PapSmear_ML" --versi 2 --version v1.0

Yang dibaca dari --src (struktur folder notebook):
    hasil_v{VERSI}/tables/pilihan_model.json   MODEL_FINAL, BEST_S2, AMBANG (ambang sensitivitas tinggi)
    models/S2_<backbone>_final.pt              bobot CNN final (notebook 03)
    models/S3_<backbone>_<clf>.joblib          pipeline S3 (hanya bila model S3 dipilih)
    preds/test_<model>.csv                     prediksi TEST (dipakai menghitung akurasi bundle)
    metadata.csv                               jumlah sel dataset (untuk keterangan "data") + kolom idx
    cache_224.npy                              gambar 224x224 notebook 01 (untuk sampel pengecekan)
  VERSI 3 memakai subfolder v3_tanpa_metaplastic/ untuk models/ dan preds/ (sama seperti notebook).

Hasil: <out>/<version>/ berisi bundle.json + file bobot + check.json. Dengan --zip juga dibuat
<out>/<version>.zip untuk diunggah lewat halaman Manajemen Model (hanya .pt + .json; bundle S3 harus
disalin manual).

check.json berisi beberapa sel TEST per kelas (gambar persis seperti input model di notebook) beserta
probabilitas notebook. Di server, `python tools/check_bundle.py models/<version>` menjalankan model web pada
sel-sel itu dan memastikan hasilnya sama dengan notebook.
"""
from __future__ import annotations

import argparse
import base64
import csv
import hashlib
import io
import json
import shutil
import sys
import zipfile
from datetime import datetime
from pathlib import Path

import numpy as np

KELAS5 = ["Superficial-Intermediate", "Parabasal", "Metaplastic", "Koilocytotic", "Dyskeratotic"]
KELAS4 = ["Superficial-Intermediate", "Parabasal", "Koilocytotic", "Dyskeratotic"]
BACKBONES = ("effnet_b0", "resnet50", "densenet121")
BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"]


def fail(msg: str) -> None:
    print(f"GAGAL: {msg}", file=sys.stderr)
    sys.exit(1)


def classes_for(versi: int) -> tuple[list[str], list[int], list[int]]:
    """(kelas, indeks normal, indeks abnormal) persis seperti sel konfigurasi notebook."""
    if versi == 3:
        return KELAS4, [0, 1], [2, 3]
    idx_n, idx_a = ([0, 1, 2], [3, 4]) if versi == 1 else ([0, 1], [2, 3, 4])
    return KELAS5, idx_n, idx_a


def read_preds(path: Path, k: int) -> tuple[list[str], np.ndarray, np.ndarray]:
    with path.open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    if not rows:
        fail(f"{path.name} kosong")
    cols = [f"p{i}" for i in range(k)]
    missing = [c for c in ["id", "label", *cols] if c not in rows[0]]
    if missing:
        fail(f"{path.name} tidak punya kolom {missing} (jumlah kelas tidak cocok dengan --versi?)")
    ids = [r["id"] for r in rows]
    y = np.array([int(float(r["label"])) for r in rows])
    p = np.array([[float(r[c]) for c in cols] for r in rows])
    return ids, y, p


def metrics(ids: list[str], y: np.ndarray, p: np.ndarray, classes: list[str], idx_n: list[int], idx_a: list[int],
            threshold: float | None) -> dict:
    k = len(classes)
    pred = p.argmax(1)
    cm = np.zeros((k, k), dtype=int)                 # baris = label sebenarnya, kolom = tebakan model
    for t, q in zip(y, pred):
        cm[t, q] += 1
    per_class, f1s = [], []
    for i, name in enumerate(classes):
        tp, n_true, n_pred = cm[i, i], cm[i].sum(), cm[:, i].sum()
        rec = tp / n_true if n_true else 0.0
        prec = tp / n_pred if n_pred else 0.0
        f1 = 2 * prec * rec / (prec + rec) if prec + rec else 0.0
        f1s.append(f1)
        per_class.append({"type": name, "recall": round(rec * 100, 1), "precision": round(prec * 100, 1),
                          "f1": round(f1, 4), "n": int(n_true)})
    abn_true = np.isin(y, idx_a)
    missed = int((abn_true & np.isin(pred, idx_n)).sum())     # sel abnormal yang tertebak kelas normal
    out = {
        "accuracy": round(float((pred == y).mean()) * 100, 2),
        "macro_f1": round(float(np.mean(f1s)), 4),
        "n_test": int(len(y)), "correct": int((pred == y).sum()), "missed": missed,
        "recall_abnormal": round(float(np.isin(pred[abn_true], idx_a).mean()) * 100, 1) if abn_true.any() else None,
        "classes": classes, "per_class": per_class, "matrix": cm.tolist(),
        "test_set_id": hashlib.sha256(",".join(sorted(map(str, ids))).encode()).hexdigest()[:16],
    }
    if threshold is not None:
        m = np.isin(y, idx_n + idx_a)
        yb = np.isin(y[m], idx_a)
        score = p[m][:, idx_a].sum(1)
        pb = score >= threshold
        tp, fn = int((pb & yb).sum()), int((~pb & yb).sum())
        tn, fp = int((~pb & ~yb).sum()), int((pb & ~yb).sum())
        out["binary"] = {"threshold": round(float(threshold), 6),
                         "sensitivity": round(tp / (tp + fn) * 100, 1) if tp + fn else None,
                         "specificity": round(tn / (tn + fp) * 100, 1) if tn + fp else None,
                         "TP": tp, "FN": fn, "TN": tn, "FP": fp}
    return out


def plan(model: str, models_dir: Path, preds_dir: Path, best_s2: str | None) -> tuple[list[str], str | None, str]:
    """(backbone yang dibutuhkan, file pipeline S3 atau None, backbone untuk Grad-CAM)."""
    have = [b for b in BACKBONES if (models_dir / f"S2_{b}_final.pt").is_file()]
    if model.startswith("S2_"):
        bb = model[3:]
        if bb not in have:
            fail(f"bobot models/S2_{bb}_final.pt tidak ditemukan")
        return [bb], None, bb
    if model == "S4_ensemble":
        # sama dengan notebook 04: semua backbone S2 yang punya prediksi TEST
        bbs = [b for b in have if (preds_dir / f"test_S2_{b}.csv").is_file()]
        if len(bbs) < 2:
            fail("S4_ensemble butuh minimal 2 bobot S2 yang lengkap")
        cam = best_s2[3:] if best_s2 and best_s2[3:] in bbs else bbs[0]
        return bbs, None, cam
    if model.startswith("S3_"):
        bb = model[3:].rsplit("_", 1)[0]
        pipe = models_dir / f"{model}.joblib"
        if bb not in have or not pipe.is_file():
            fail(f"{model} butuh models/S2_{bb}_final.pt dan models/{model}.joblib")
        return [bb], pipe.name, bb
    fail(f"model {model} tidak bisa dipakai di web (S1 butuh kontur buatan ahli). Pilih S2/S3/S4 dengan --model.")
    raise AssertionError


def check_weights(folder: Path, weights: dict[str, str], n_classes: int) -> None:
    """Coba muat bobot ke arsitektur yang sama dengan backend (bila PyTorch terpasang)."""
    try:
        import torch
        from torch import nn
        from torchvision import models as tvm
    except ImportError:
        print("  (PyTorch tidak terpasang: pengecekan bobot dilewati)")
        return
    for bb, wf in weights.items():
        m = getattr(tvm, {"effnet_b0": "efficientnet_b0"}.get(bb, bb))(weights=None)
        if bb == "effnet_b0":
            m.classifier[1] = nn.Linear(m.classifier[1].in_features, n_classes)
        elif bb == "resnet50":
            m.fc = nn.Linear(m.fc.in_features, n_classes)
        else:
            m.classifier = nn.Linear(m.classifier.in_features, n_classes)
        m.load_state_dict(torch.load(folder / wf, map_location="cpu", weights_only=True))
        print(f"  bobot {wf}: cocok dengan arsitektur {bb} ({n_classes} kelas)")


def check_samples(src: Path, ids: list[str], y: np.ndarray, p: np.ndarray, per_class: int) -> dict | None:
    """Sel TEST untuk tools/check_bundle.py: gambar dari cache_224.npy (persis input model di notebook 03/04)
    + probabilitas notebook. Dipilih acak tetapi tetap (seed 0), `per_class` sel per kelas."""
    if per_class <= 0:
        return None
    f_cache, f_meta = src / "cache_224.npy", src / "metadata.csv"
    if not (f_cache.is_file() and f_meta.is_file()):
        print("  (cache_224.npy / metadata.csv tidak ada di --src: sampel pengecekan dilewati)")
        return None
    try:
        from PIL import Image
    except ImportError:
        print("  (Pillow tidak terpasang: sampel pengecekan dilewati)")
        return None
    with f_meta.open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    # kolom idx = nomor baris di cache_224.npy (notebook 01); tanpa kolom itu dipakai urutan baris metadata
    row_of = {r["id"]: int(float(r["idx"])) if r.get("idx") else i for i, r in enumerate(rows)}
    try:
        cache = np.load(f_cache, mmap_mode="r")
    except (OSError, ValueError):                    # sebagian sistem file (mis. mount Drive) menolak mmap
        cache = np.load(f_cache)
    if cache.ndim != 4 or cache.shape[1:] != (224, 224, 3):
        print(f"  (cache_224.npy berbentuk {cache.shape}, bukan (N, 224, 224, 3): sampel pengecekan dilewati)")
        return None
    rng = np.random.default_rng(0)
    samples = []
    for c in np.unique(y):
        pool = [int(i) for i in np.flatnonzero(y == c) if row_of.get(ids[i], len(cache)) < len(cache)]
        picked = sorted(rng.choice(pool, size=min(per_class, len(pool)), replace=False)) if pool else []
        for i in picked:
            buf = io.BytesIO()
            Image.fromarray(np.ascontiguousarray(cache[row_of[ids[i]]])).save(buf, format="PNG")
            samples.append({"id": ids[i], "label": int(y[i]), "probs": [float(v) for v in p[i]],
                            "png": base64.b64encode(buf.getvalue()).decode("ascii")})
    if not samples:
        print("  (id prediksi TEST tidak ditemukan di metadata.csv: sampel pengecekan dilewati)")
        return None
    return {"format": 1, "input": "cache_224.npy notebook 01", "samples": samples}


def count_dataset(src: Path, versi: int) -> int | None:
    f = src / "metadata.csv"
    if not f.is_file():
        return None
    with f.open(newline="", encoding="utf-8") as fh:
        rows = list(csv.DictReader(fh))
    if versi == 3 and rows and "kelas" in rows[0]:
        rows = [r for r in rows if r["kelas"] != "Metaplastic"]
    return len(rows)


def main() -> None:
    ap = argparse.ArgumentParser(description="Buat bundle model PapScan dari hasil notebook Colab")
    ap.add_argument("--src", required=True, help="folder WORK_DIR notebook, mis. /content/drive/MyDrive/PapSmear_ML")
    ap.add_argument("--versi", type=int, required=True, choices=[1, 2, 3], help="VERSI di notebook (harus sama dengan PAPSCAN_VERSI server)")
    ap.add_argument("--version", required=True, help="nama versi di web, mis. v1.0")
    ap.add_argument("--model", default="", help="paksa model tertentu, mis. S2_effnet_b0 (bawaan: MODEL_FINAL notebook 04)")
    ap.add_argument("--out", default=str(Path(__file__).resolve().parent.parent / "models"), help="folder tujuan (bawaan backend/models)")
    ap.add_argument("--data", default="", help='keterangan data latih, mis. "SIPaKMeD + 112 koreksi"')
    ap.add_argument("--job", default="", help="ID job latih ulang dari web (train-...), bila bundle ini hasil latih ulang")
    ap.add_argument("--zip", action="store_true", help="buat juga <version>.zip untuk diunggah lewat web")
    ap.add_argument("--force", action="store_true", help="timpa folder versi yang sudah ada")
    ap.add_argument("--cek", type=int, default=10, help="jumlah sel TEST per kelas untuk check.json (0 = tanpa)")
    a = ap.parse_args()

    if not all(ch.isalnum() or ch in "._-" for ch in a.version):
        fail("--version hanya boleh huruf, angka, titik, garis bawah, dan strip")
    src = Path(a.src)
    base = src if a.versi in (1, 2) else src / "v3_tanpa_metaplastic"
    models_dir, preds_dir = base / "models", base / "preds"
    f_pilih = src / f"hasil_v{a.versi}" / "tables" / "pilihan_model.json"
    if not f_pilih.is_file():
        fail(f"{f_pilih} tidak ada. Jalankan notebook 04 dengan VERSI = {a.versi} dulu.")
    pilihan = json.loads(f_pilih.read_text(encoding="utf-8"))
    ambang: dict[str, float] = pilihan.get("AMBANG") or {}
    model = a.model or pilihan["MODEL_FINAL"]
    if model.startswith("S1_"):
        print(f"MODEL_FINAL {model} tidak bisa dipakai di web (butuh kontur ahli). Memakai {pilihan['BEST_S2']}.")
        model = pilihan["BEST_S2"]
    classes, idx_n, idx_a = classes_for(a.versi)
    bbs, pipe, cam_bb = plan(model, models_dir, preds_dir, pilihan.get("BEST_S2"))

    f_test = preds_dir / f"test_{model}.csv"
    if not f_test.is_file():
        fail(f"{f_test} tidak ada (prediksi TEST {model}).")
    ids, y, p = read_preds(f_test, len(classes))
    thr = ambang.get(model)
    met = metrics(ids, y, p, classes, idx_n, idx_a, thr)

    out = Path(a.out) / a.version
    if out.exists():
        if not a.force:
            fail(f"{out} sudah ada (pakai --force untuk menimpa, atau nama versi lain)")
        shutil.rmtree(out)
    out.mkdir(parents=True)
    weights = {}
    for bb in bbs:
        name = f"S2_{bb}_final.pt"
        shutil.copy2(models_dir / name, out / name)
        weights[bb] = name
    if pipe:
        shutil.copy2(models_dir / pipe, out / pipe)
    mtime = datetime.fromtimestamp(max((models_dir / w).stat().st_mtime for w in weights.values()))
    n_data = count_dataset(src, a.versi)
    data_desc = a.data or (f"SIPaKMeD + koreksi ({a.job})" if a.job
                           else f"SIPaKMeD ({n_data:,} sel)".replace(",", ".") if n_data else "SIPaKMeD")
    deployable = {k: float(v) for k, v in ambang.items() if not k.startswith("S1_")}
    bundle = {
        "format": 1, "version": a.version, "model": model, "classes": classes, "versi": a.versi, "img_size": 224,
        "weights": weights, "s3_pipeline": pipe, "cam_backbone": cam_bb,
        "threshold_abnormal": float(thr) if thr is not None else None, "thresholds": deployable,
        "target_sens": pilihan.get("TARGET_SENS"),
        "trained_at": f"{mtime.day} {BULAN[mtime.month - 1]} {mtime.year}", "data_desc": data_desc,
        "retrain_job": a.job or None, "metrics": {**met, "source": f_test.name},
        "created_at": datetime.now().isoformat(timespec="seconds"), "created_with": "tools/import_model.py",
    }
    (out / "bundle.json").write_text(json.dumps(bundle, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Bundle {a.version}: {model} | kelas {len(classes)} | VERSI {a.versi}")
    print(f"  akurasi TEST {met['accuracy']}% ({met['correct']}/{met['n_test']}), macro-F1 {met['macro_f1']}, "
          f"abnormal terlewat {met['missed']}, test set {met['test_set_id']}")
    if thr is not None:
        b = met["binary"]
        print(f"  ambang skrining {thr:.3f}: sensitivity {b['sensitivity']}%, specificity {b['specificity']}%")
    chk = check_samples(src, ids, y, p, a.cek)
    if chk:
        chk.update(model=model, classes=classes, versi=a.versi, source=f_test.name)
        (out / "check.json").write_text(json.dumps(chk), encoding="utf-8")
        print(f"  sampel pengecekan: {len(chk['samples'])} sel TEST -> check.json "
              f"(di server: python tools/check_bundle.py models/{a.version})")
    check_weights(out, weights, len(classes))
    print(f"  disimpan di {out}")

    if a.zip:
        if pipe:
            print("  --zip dilewati: bundle S3 berisi file .joblib (pickle) yang tidak diterima upload web. "
                  "Salin folder di atas ke backend/models/ lalu klik 'Muat ulang' di Manajemen Model.")
        else:
            zpath = out.parent / f"{a.version}.zip"
            with zipfile.ZipFile(zpath, "w", zipfile.ZIP_STORED) as zf:
                for f in sorted(out.iterdir()):
                    zf.write(f, f"{a.version}/{f.name}")
            print(f"  zip untuk diunggah: {zpath}")


if __name__ == "__main__":
    main()
