"""Deteksi kandidat sel otomatis (tombol "Deteksi otomatis" di halaman Pilih Sel).

Ini pengolahan citra klasik, BUKAN model hasil training, jadi hasilnya usulan awal yang
dirapikan dokter (geser, ubah ukuran, hapus, tambah manual). Langkahnya:
  1. perkecil gambar ke sisi terpanjang 1024 px,
  2. pisahkan sel dari latar: jarak warna (CIELAB) tiap piksel ke warna latar, ambang Otsu,
  3. cari inti: piksel gelap di dalam sel (ambang Otsu kecerahan),
  4. pisahkan sel yang menempel dengan watershed, satu bibit per inti,
  5. buang kandidat yang terlalu kecil (sel radang/debris) atau yang isinya hampir hanya inti,
  6. buat kotak persegi per sel (format frontend: pusat x, y dan lebar dalam persen).
Rencana pengganti yang lebih akurat (detektor terlatih) ada di INTEGRASI.md.
"""
from __future__ import annotations

import numpy as np
from PIL import Image
from scipy import ndimage as ndi
from skimage import color, filters, measure, morphology, segmentation

WORK_SIDE = 1024
MIN_SIZE_PCT, MAX_SIZE_PCT = 3.0, 30.0     # sama dengan MIN_SIZE / MAX_SIZE di PilihSel.tsx


def _iou(a: tuple[float, float, float, float], b: tuple[float, float, float, float]) -> float:
    ax0, ay0, ax1, ay1 = a
    bx0, by0, bx1, by1 = b
    iw, ih = max(0.0, min(ax1, bx1) - max(ax0, bx0)), max(0.0, min(ay1, by1) - max(ay0, by0))
    inter = iw * ih
    return inter / ((ax1 - ax0) * (ay1 - ay0) + (bx1 - bx0) * (by1 - by0) - inter + 1e-9)


def detect_cells(img: Image.Image, max_cells: int = 30) -> list[dict[str, float]]:
    """Kembalikan daftar {x, y, size, score}; x, y = pusat (persen), size = lebar kotak (persen lebar gambar)."""
    W, H = img.size
    f = min(1.0, WORK_SIDE / max(W, H))
    small = img.convert("RGB")
    if f < 1.0:
        small = small.resize((round(W * f), round(H * f)), Image.Resampling.BILINEAR)
    a = np.asarray(small, dtype=np.float32) / 255.0
    h, w = a.shape[:2]
    lab = color.rgb2lab(a)
    L = lab[..., 0]

    # 1) latar = median warna piksel paling terang; sel = warnanya cukup jauh dari latar
    bright = L >= np.percentile(L, 60)
    bg = np.median(lab[bright], axis=0)
    dist = np.sqrt(((lab - bg) ** 2).sum(axis=-1))
    dist = ndi.gaussian_filter(dist, 1.5)
    t_fg = float(np.clip(filters.threshold_otsu(dist), 6.0, 30.0))
    fg = dist > t_fg
    fg = ndi.binary_opening(fg, structure=morphology.disk(2))
    fg = morphology.remove_small_objects(fg, max_size=int(0.0004 * h * w))
    fg = ndi.binary_fill_holes(fg)
    if not fg.any():
        return []

    # 2) inti = bagian gelap di dalam sel
    t_nuc = min(filters.threshold_otsu(L[fg]), float(np.percentile(L[fg], 25)))
    nuc = (L < t_nuc) & fg
    nuc = ndi.binary_opening(nuc, structure=morphology.disk(1))
    nuc = morphology.remove_small_objects(nuc, max_size=int(0.00003 * h * w))
    nuc_lab = measure.label(nuc)

    # 3) watershed: satu bibit per inti; komponen sel tanpa inti terlihat dapat bibit di titik terdalamnya
    edt = ndi.distance_transform_edt(fg)
    markers = np.zeros((h, w), dtype=np.int32)
    k = 0
    for r in measure.regionprops(nuc_lab):
        cy, cx = (int(round(v)) for v in r.centroid)
        if fg[cy, cx]:
            k += 1
            markers[cy, cx] = k
    fg_lab = measure.label(fg)
    for r in measure.regionprops(fg_lab):
        sl = fg_lab[r.slice] == r.label
        if not (markers[r.slice][sl] > 0).any():
            idx = np.argmax(np.where(sl, edt[r.slice], -1))
            yy, xx = np.unravel_index(idx, sl.shape)
            k += 1
            markers[r.slice[0].start + yy, r.slice[1].start + xx] = k
    regions = segmentation.watershed(-edt, markers, mask=fg)

    # 4) saring kandidat dan buat kotak
    d_min = 0.03 * max(h, w)
    cand: list[tuple[float, tuple[float, float, float, float]]] = []
    for r in measure.regionprops(regions):
        d = r.equivalent_diameter_area
        if d < d_min:
            continue                                   # sel radang / debris
        y0, x0, y1, x1 = r.bbox
        n_area = int(nuc[r.slice][r.image].sum())
        if n_area / r.area > 0.55:
            continue                                   # hampir hanya inti (sel radang bertumpuk)
        side = max(y1 - y0, x1 - x0) * 1.12
        if side > 1.15 * MAX_SIZE_PCT / 100 * w:
            continue                                   # gumpalan/kelompok sel besar, bukan sel tunggal
        side = float(np.clip(side, MIN_SIZE_PCT / 100 * w, MAX_SIZE_PCT / 100 * w))
        cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
        n_nuc = len(np.unique(nuc_lab[r.slice][r.image & nuc[r.slice]]))
        touches = x0 <= 1 or y0 <= 1 or x1 >= w - 1 or y1 >= h - 1
        crowd = 1.0 if n_nuc <= 1 else 0.8 if n_nuc == 2 else 0.65    # banyak inti = kelompok, tetap diusulkan
        score = float(r.solidity) * crowd * (0.6 if touches else 1.0)
        cand.append((score, (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)))

    # 5) buang kotak yang sangat tumpang tindih (non-maximum suppression)
    cand.sort(key=lambda c: -c[0])
    kept: list[tuple[float, tuple[float, float, float, float]]] = []
    for sc, box in cand:
        if all(_iou(box, kb) < 0.35 for _, kb in kept):
            kept.append((sc, box))
        if len(kept) >= max_cells:
            break

    out = []
    for sc, (bx0, by0, bx1, by1) in kept:
        side = bx1 - bx0
        size_pct = side / w * 100
        # geser kotak masuk ke dalam gambar (sama dengan clampPos di frontend)
        hw, hh = side / 2, side / 2
        cx = min(max((bx0 + bx1) / 2, hw), w - hw)
        cy = min(max((by0 + by1) / 2, hh), h - hh)
        out.append({"x": round(cx / w * 100, 2), "y": round(cy / h * 100, 2),
                    "size": round(size_pct, 2), "score": round(sc, 3)})
    out.sort(key=lambda c: (round(c["y"] / 12), c["x"]))   # urutan baca: atas → bawah, kiri → kanan
    return out
