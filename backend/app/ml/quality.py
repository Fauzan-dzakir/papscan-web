"""Pengecekan file upload: format, ukuran, resolusi, ketajaman. Aturannya sama dengan halaman Upload Gambar."""
from __future__ import annotations

import io
import warnings
from dataclasses import dataclass

import numpy as np
from PIL import Image, UnidentifiedImageError
from scipy import ndimage

OK_EXT = ("bmp", "jpg", "jpeg", "png")
PIL_FORMATS = {"BMP", "JPEG", "PNG"}
Image.MAX_IMAGE_PIXELS = 60_000_000      # tolak "bom dekompresi"


@dataclass
class Check:
    format_ok: bool
    size_ok: bool
    res_ok: bool
    sharp: bool
    width: int = 0
    height: int = 0
    sharpness: float = 0.0
    reason: str | None = None
    image: Image.Image | None = None

    @property
    def valid(self) -> bool:
        return self.format_ok and self.size_ok and self.res_ok


def sharpness(img: Image.Image) -> float:
    """Varian Laplacian pada citra abu-abu yang diperkecil ke sisi terpanjang 512 px. Makin kecil makin buram.

    Kalibrasi pada contoh lapang pandang SIPaKMeD: gambar asli 10–47, blur Gaussian r=3 → 2,5–12,
    r=6 → 1–5. Batas bawaan 5 (PAPSCAN_SHARPNESS_MIN) hanya memberi peringatan, file tidak ditolak.
    """
    g = img.convert("L")
    f = 512 / max(g.size)
    g = g.resize((max(1, round(g.width * f)), max(1, round(g.height * f))), Image.Resampling.BILINEAR)
    a = np.asarray(g, dtype=np.float32)
    return float(ndimage.laplace(a).var())


def check_upload(filename: str, data: bytes, *, max_mb: int, min_side: int, sharp_min: float) -> Check:
    ext = filename.rsplit(".", 1)[-1].lower() if "." in filename else ""
    size_ok = len(data) <= max_mb * 1024 * 1024
    if ext not in OK_EXT:
        return Check(False, size_ok, False, True, reason="Format tidak didukung. Gunakan BMP, JPG, atau PNG.")
    if not size_ok:
        return Check(True, False, False, True, reason=f"Ukuran file melebihi {max_mb} MB.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            img = Image.open(io.BytesIO(data))
            if img.format not in PIL_FORMATS:
                raise UnidentifiedImageError(img.format)
            img.load()
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError,
            Image.DecompressionBombWarning, SyntaxError):
        return Check(False, True, False, True, reason="File bukan gambar BMP/JPG/PNG yang valid atau rusak.")
    w, h = img.size
    rgb = img.convert("RGB")
    if max(w, h) < min_side:
        return Check(True, True, False, True, w, h,
                     reason=f"Resolusi terlalu kecil. Sisi terpanjang minimal {min_side} px.")
    s = sharpness(rgb)
    return Check(True, True, True, s >= sharp_min, w, h, round(s, 1), None, rgb)
