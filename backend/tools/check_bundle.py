"""Cek bundle model: apakah model di web memberi hasil yang sama dengan notebook Colab.

tools/import_model.py menyisipkan check.json ke bundle: beberapa sel TEST per kelas (gambar 224x224 dari
cache_224.npy, persis input model di notebook) beserta probabilitas yang dihitung notebook. Alat ini
menjalankan model bundle lewat kode yang sama dengan endpoint analisis (TorchPredictor: normalisasi, urutan
kelas, ensemble S4 / pipeline S3) lalu membandingkan probabilitasnya.

Notebook menghitung di GPU dengan float16 (AMP), server di CPU dengan float32, jadi selisih kecil (biasanya
< 0,01) wajar. Selisih besar berarti ada yang tidak cocok: bobot, urutan kelas, VERSI, atau versi notebook.

Contoh (dari folder backend):
    python tools/check_bundle.py models/v1.0
Kode keluar: 0 = cocok, 1 = tidak cocok, 2 = tidak bisa dicek.
"""
from __future__ import annotations

import argparse
import base64
import io
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main() -> int:
    ap = argparse.ArgumentParser(description="Bandingkan prediksi model bundle dengan prediksi notebook Colab")
    ap.add_argument("bundle", help="folder bundle, mis. models/v1.0")
    ap.add_argument("--tol", type=float, default=0.05, help="selisih probabilitas terbesar yang masih dianggap sama")
    a = ap.parse_args()

    import numpy as np
    from PIL import Image

    from app.config import get_settings
    from app.labels import CELL_TYPES
    from app.ml.predictor import BundleError, TorchPredictor

    folder = Path(a.bundle)
    f_check = folder / "check.json"
    if not f_check.is_file():
        print(f"Tidak bisa dicek: {f_check} tidak ada. Buat ulang bundle dengan tools/import_model.py versi terbaru "
              "dari folder Colab yang berisi cache_224.npy (hasil notebook 01).")
        return 2
    s = get_settings()
    try:
        pred = TorchPredictor(folder, device=s.device, threads=s.torch_threads)
    except (BundleError, OSError, RuntimeError) as e:
        print(f"Tidak bisa dicek: bundle gagal dimuat: {e}")
        return 2
    chk = json.loads(f_check.read_text(encoding="utf-8"))
    samples = chk["samples"]
    if chk.get("classes", pred.classes) != pred.classes:
        print(f"TIDAK COCOK: urutan kelas check.json {chk['classes']} berbeda dengan bundle {pred.classes}")
        return 1

    imgs = [Image.open(io.BytesIO(base64.b64decode(x["png"]))).convert("RGB") for x in samples]
    got = []
    for i in range(0, len(imgs), 16):           # batch 16, sama dengan endpoint analisis
        for cell in pred.predict(imgs[i:i + 16]):
            got.append([cell.probs[CELL_TYPES.index(c)] for c in pred.classes])
    got = np.asarray(got)
    ref = np.asarray([x["probs"] for x in samples])
    diff = np.abs(got - ref).max(1)
    same_top = got.argmax(1) == ref.argmax(1)
    label = np.asarray([x["label"] for x in samples])

    print(f"Bundle {pred.version}: {pred.name} | kelas {len(pred.classes)} | dibandingkan dengan "
          f"{chk.get('source', 'notebook')}")
    print(f"  {len(samples)} sel TEST | tebakan sama dengan notebook: {int(same_top.sum())}/{len(samples)} | "
          f"tebakan benar (label asli): {int((got.argmax(1) == label).sum())}/{len(samples)}")
    print(f"  selisih probabilitas: rata-rata {diff.mean():.4f}, terbesar {diff.max():.4f} (batas {a.tol})")
    versi = chk.get("versi", pred.meta.get("versi"))
    if versi is not None and versi != s.versi:
        print(f"  PERHATIAN: bundle dibuat dengan VERSI {versi}, server memakai PAPSCAN_VERSI={s.versi}. "
              "Ambang skrining akan dimatikan; samakan dulu sebelum dipakai.")
    if diff.max() <= a.tol:
        if not same_top.all():
            print(f"  catatan: {int((~same_top).sum())} sel beda tebakan hanya karena dua kelas teratasnya hampir seri; "
                  "probabilitasnya tetap sama.")
        print("COCOK: model di web memberi hasil yang sama dengan notebook.")
        return 0
    print("TIDAK COCOK. Sel dengan selisih terbesar:")
    for i in np.argsort(-diff)[:5]:
        print(f"  {samples[i]['id']}: notebook {pred.classes[int(ref[i].argmax())]} {ref[i].max():.3f}, "
              f"web {pred.classes[int(got[i].argmax())]} {got[i].max():.3f} (selisih {diff[i]:.3f})")
    print("Kemungkinan penyebab: bobot tertukar/rusak, VERSI notebook berbeda, atau bundle dibuat dari folder "
          "Colab yang hasil notebooknya sudah diganti setelah training.")
    return 1


if __name__ == "__main__":
    sys.exit(main())
