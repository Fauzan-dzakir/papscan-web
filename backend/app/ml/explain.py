"""Mengubah keluaran model menjadi data yang dibutuhkan halaman Hasil Analisis.

- persen bulat yang jumlahnya tepat 100,
- ringkasan heatmap {x, y, r} (dipakai gradien radial frontend saat ini),
- gambar heatmap Grad-CAM transparan (PNG) untuk ditumpuk di atas crop sel,
- teks "Alasan model".

Catatan jujur soal teks alasan: CNN tidak menghasilkan kalimat. Teksnya disusun dari
(1) keputusan dan probabilitas model, (2) lokasi area paling berpengaruh menurut Grad-CAM,
dan (3) ciri morfologi khas jenis sel itu sebagai bahan cocokkan bagi dokter.
"""
from __future__ import annotations

import numpy as np
from PIL import Image

from ..labels import CELL_TYPES

CIRI = {
    "Superficial-Intermediate": "sitoplasma lebar dan pipih berbentuk poligonal dengan inti kecil "
                                "(piknotik pada sel superfisial); rasio inti-sitoplasma kecil",
    "Parabasal": "sel kecil bulat dengan sitoplasma padat dan inti relatif besar; "
                 "rasio inti-sitoplasma tinggi, khas sel yang belum matang",
    "Metaplastic": "sel bulat hingga poligonal dengan batas tegas, sitoplasma padat kadang bertonjolan, "
                   "inti bulat di tengah",
    "Koilocytotic": "rongga terang lebar di sekitar inti (halo perinuklear) dengan inti membesar dan gelap, "
                    "kadang berinti dua; terkait infeksi HPV",
    "Dyskeratotic": "sitoplasma oranye/eosinofilik tanda keratinisasi dini, sel kecil dengan inti gelap "
                    "atau piknotik, sering berkelompok",
}


def round_percent(probs: np.ndarray) -> list[int]:
    """Probabilitas → persen bulat yang jumlahnya tepat 100 (metode sisa terbesar)."""
    raw = np.asarray(probs, dtype=np.float64) * 100
    base = np.floor(raw).astype(int)
    rest = 100 - int(base.sum())
    order = np.argsort(-(raw - base), kind="stable")
    for i in order[:max(rest, 0)]:
        base[i] += 1
    return [int(v) for v in base]


def cam_is_flat(cam: np.ndarray | None) -> bool:
    return cam is None or float(cam.max() - cam.min()) < 1e-6


def heat_summary(cam: np.ndarray | None) -> dict[str, float]:
    """Pusat dan jari-jari area Grad-CAM ≥ 50% (persen dari sisi crop)."""
    if cam_is_flat(cam):
        return {"x": 50.0, "y": 50.0, "r": 26.0}
    h, w = cam.shape
    m = cam >= 0.5
    wts = cam * m
    yy, xx = np.mgrid[0:h, 0:w]
    tot = float(wts.sum())
    cx, cy = float((xx * wts).sum() / tot), float((yy * wts).sum() / tot)
    r = float(np.sqrt(m.sum() / np.pi)) / w * 100 * 1.15
    return {"x": round(cx / w * 100, 1), "y": round(cy / h * 100, 1), "r": round(min(48.0, max(12.0, r)), 1)}


def location_words(x: float, y: float) -> str:
    if abs(x - 50) < 15 and abs(y - 50) < 15:
        return "bagian tengah sel"
    vert = "atas" if y < 38 else "bawah" if y > 62 else ""
    horiz = "kiri" if x < 38 else "kanan" if x > 62 else ""
    return "bagian " + " ".join(p for p in (horiz, vert) if p) if (vert or horiz) else "bagian tengah sel"


def render_heatmap(cam: np.ndarray) -> Image.Image:
    """Grad-CAM → PNG RGBA: kuning (sedang) ke oranye-merah (paling berpengaruh), transparan di area rendah."""
    c = np.clip(cam, 0, 1)
    stops = np.array([0.0, 0.45, 0.75, 1.0])
    colors = np.array([[245, 200, 40], [245, 170, 30], [240, 110, 20], [225, 50, 20]], dtype=np.float32)
    rgb = np.stack([np.interp(c, stops, colors[:, k]) for k in range(3)], axis=-1)
    alpha = np.where(c < 0.2, 0.0, 0.72 * (np.clip(c - 0.2, 0, None) / 0.8) ** 0.8) * 255
    rgba = np.concatenate([rgb, alpha[..., None]], axis=-1).astype(np.uint8)
    return Image.fromarray(rgba, "RGBA")


def reason_text(*, probs_pct: list[int], predicted: str, threshold: int, heat: dict[str, float],
                cam_flat: bool, p_abnormal: float, threshold_abnormal: float | None, flagged: bool,
                demo: bool) -> str:
    conf = probs_pct[CELL_TYPES.index(predicted)]
    others = sorted(((probs_pct[i], t) for i, t in enumerate(CELL_TYPES) if t != predicted), reverse=True)
    p2, second = others[0]
    parts = []
    if demo:
        parts.append("MODE DEMO: angka ini acak, bukan hasil model. Pasang bobot model dari Colab sebelum dipakai.")
    parts.append(f"Model paling yakin sel ini {predicted} ({conf}%).")
    if not cam_flat:
        parts.append(f"Area yang paling memengaruhi keputusan ada di {location_words(heat['x'], heat['y'])} (lihat heatmap).")
    parts.append(f"Ciri khas {predicted} untuk dicocokkan: {CIRI[predicted]}.")
    if conf < threshold:
        parts.append(f"Keyakinan di bawah batas {threshold}%: model juga mempertimbangkan {second} ({p2}%), "
                     "jadi jenis sel ini perlu ditentukan dokter.")
    if flagged and threshold_abnormal is not None:
        parts.append(f"Peluang total kelas abnormal {round(p_abnormal * 100)}% melewati ambang skrining "
                     f"{round(threshold_abnormal * 100)}% (ambang sensitivitas tinggi), jadi sel ini tetap ditandai untuk ditinjau.")
    return " ".join(parts)
