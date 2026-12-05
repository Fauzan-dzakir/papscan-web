"""Preprocessing citra sel. HARUS identik dengan training (notebook 01 dan 06).

Training: crop sel tunggal SIPaKMeD → pad jadi persegi dengan warna latar (median piksel tepi)
→ resize bicubic 224×224 → ToTensor → Normalize mean/std ImageNet.
Di web: dokter memilih kotak persegi pada lapang pandang → crop dari gambar asli (resolusi penuh)
→ langkah yang sama persis.
"""
from __future__ import annotations

import numpy as np
from PIL import Image

IMG_SIZE = 224
MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)


def pad_resize(img: Image.Image, size: int = IMG_SIZE) -> Image.Image:
    """Sama persis dengan pad_resize() di notebook 01: pad ke persegi dengan warna latar, lalu resize."""
    img = img.convert("RGB")
    a = np.asarray(img)
    tepi = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    bg = tuple(int(v) for v in np.median(tepi, axis=0))
    s = max(img.size)
    kanvas = Image.new("RGB", (s, s), bg)
    kanvas.paste(img, ((s - img.width) // 2, (s - img.height) // 2))
    return kanvas.resize((size, size), Image.Resampling.BICUBIC)


def to_array(img224: Image.Image) -> np.ndarray:
    """Setara T.ToTensor() + T.Normalize(MEAN, STD): float32, bentuk (3, H, W)."""
    a = np.asarray(img224.convert("RGB"), dtype=np.float32) / 255.0
    return ((a - MEAN) / STD).transpose(2, 0, 1)


def box_from_percent(width: int, height: int, x: float, y: float, size: float) -> tuple[int, int, int]:
    """Kotak frontend (pusat x,y dan lebar `size`, semua persen) → (kiri, atas, sisi) dalam piksel.

    Di frontend, `size` adalah persen dari LEBAR gambar dan kotaknya persegi dalam piksel.
    Kotak digeser masuk bila keluar dari gambar.
    """
    side = int(round(size / 100.0 * width))
    side = max(8, min(side, width, height))
    left = int(round(x / 100.0 * width - side / 2))
    top = int(round(y / 100.0 * height - side / 2))
    left = min(max(0, left), width - side)
    top = min(max(0, top), height - side)
    return left, top, side


def crop_cell(img: Image.Image, box: tuple[int, int, int]) -> Image.Image:
    left, top, side = box
    return img.crop((left, top, left + side, top + side))
