"""Bagian ML: preprocessing harus identik dengan notebook, Grad-CAM, deteksi sel, pembulatan persen."""
from __future__ import annotations

import io

import numpy as np
import pytest
import torch
from PIL import Image

from app.ml.detector import detect_cells
from app.ml.explain import heat_summary, reason_text, render_heatmap, round_percent
from app.ml.gradcam import grad_cam, target_layer
from app.ml.predictor import TorchPredictor, build_model
from app.ml.preprocess import box_from_percent, crop_cell, pad_resize, to_array
from app.ml.quality import check_upload

from .conftest import SMEAR, write_bundle


def notebook_pad_resize(img, size=224):
    """Salinan persis pad_resize() dari notebook 01 (sel 19)."""
    a = np.asarray(img)
    tepi = np.concatenate([a[0], a[-1], a[:, 0], a[:, -1]])
    bg = tuple(int(v) for v in np.median(tepi, axis=0))
    s = max(img.size)
    kanvas = Image.new('RGB', (s, s), bg)
    kanvas.paste(img, ((s - img.width) // 2, (s - img.height) // 2))
    return kanvas.resize((size, size), Image.Resampling.BICUBIC)


@pytest.mark.parametrize("w,h", [(180, 120), (97, 233), (224, 224), (500, 499)])
def test_preprocessing_sama_dengan_notebook(w, h):
    rng = np.random.default_rng(w * h)
    img = Image.fromarray(rng.integers(0, 256, (h, w, 3), dtype=np.uint8))
    ours, ref = pad_resize(img), notebook_pad_resize(img)
    assert np.array_equal(np.asarray(ours), np.asarray(ref))
    from torchvision import transforms as T
    eval_tf = T.Compose([T.ToTensor(), T.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225])])
    assert np.allclose(to_array(ours), eval_tf(ref).numpy(), atol=1e-6)


def test_kotak_selalu_di_dalam_gambar():
    for x, y, size in [(0, 0, 10), (100, 100, 10), (50, 50, 200), (99, 1, 0.1)]:
        left, top, side = box_from_percent(1600, 1200, x, y, size)
        assert 8 <= side <= 1200
        assert 0 <= left and left + side <= 1600 and 0 <= top and top + side <= 1200
    img = Image.new("RGB", (1600, 1200), (200, 200, 200))
    assert crop_cell(img, box_from_percent(1600, 1200, 50, 50, 10)).size == (160, 160)


def test_persen_dibulatkan_jumlah_100():
    rng = np.random.default_rng(1)
    for _ in range(200):
        p = rng.dirichlet(np.ones(5))
        r = round_percent(p)
        assert sum(r) == 100 and all(v >= 0 for v in r)
        assert int(np.argmax(r)) == int(np.argmax(p)) or max(r) == r[int(np.argmax(p))]


@pytest.mark.parametrize("backbone", ["resnet50", "densenet121", "effnet_b0"])
def test_gradcam_bentuk_dan_rentang(backbone):
    torch.manual_seed(0)
    model = build_model(backbone, 5).eval()
    x = torch.randn(2, 3, 224, 224)
    layer = target_layer(model, backbone)
    cam = grad_cam(model, layer, x, [1, 3])
    assert not layer._forward_hooks, "hook Grad-CAM harus dilepas lagi"
    assert cam.shape == (2, 224, 224)
    assert cam.min() >= 0 and cam.max() <= 1 + 1e-6
    if backbone == "resnet50":               # bobot acak EfficientNet memberi aktivasi ~0 (CAM datar), wajar
        assert cam[0].max() - cam[0].min() > 0.5


@pytest.mark.parametrize("backbone", ["resnet50", "densenet121", "effnet_b0"])
def test_gradcam_hemat_sama_dengan_backward_penuh(backbone):
    """Grad-CAM hemat (graf dimulai di layer target) = backward sampai input seperti pytorch-grad-cam."""
    torch.manual_seed(0)
    model = build_model(backbone, 5).eval().requires_grad_(False)      # seperti di TorchPredictor
    x, targets = torch.randn(2, 3, 224, 224), [1, 3]
    layer = target_layer(model, backbone)
    got = grad_cam(model, layer, x, targets)

    store = {}

    def hook(_m, _i, out):
        store["act"] = out.detach().clone()
        out.register_hook(lambda g: store.update(grad=g))

    h = layer.register_forward_hook(hook)
    model(x.clone().requires_grad_(True))[[0, 1], targets].sum().backward()
    h.remove()
    cam = torch.relu((store["grad"].mean((2, 3), keepdim=True) * store["act"]).sum(1, keepdim=True))
    cam = torch.nn.functional.interpolate(cam, size=(224, 224), mode="bilinear", align_corners=False)[:, 0].numpy()
    lo, hi = cam.min((1, 2), keepdims=True), cam.max((1, 2), keepdims=True)
    np.testing.assert_allclose(got, (cam - lo) / np.maximum(hi - lo, 1e-8), atol=1e-5)


def test_heatmap_png_transparan():
    yy, xx = np.mgrid[0:224, 0:224]
    cam = np.exp(-((xx - 160) ** 2 + (yy - 60) ** 2) / (2 * 30 ** 2))
    img = render_heatmap(cam)
    assert img.mode == "RGBA" and img.size == (224, 224)
    a = np.asarray(img)[..., 3]
    assert a[60, 160] > 150 and a[200, 20] == 0
    h = heat_summary(cam)
    assert h["x"] > 60 and h["y"] < 40 and 12 <= h["r"] <= 48
    assert heat_summary(np.zeros((224, 224))) == {"x": 50.0, "y": 50.0, "r": 26.0}


def test_alasan_jujur_saat_ragu_dan_demo():
    txt = reason_text(probs_pct=[10, 5, 45, 30, 10], predicted="Metaplastic", threshold=70,
                      heat={"x": 50, "y": 50, "r": 20}, cam_flat=True, p_abnormal=0.85, threshold_abnormal=0.3,
                      flagged=False, demo=True)
    assert txt.startswith("MODE DEMO")
    assert "Koilocytotic (30%)" in txt and "heatmap" not in txt


def test_predictor_memuat_bundle_dan_memprediksi(tmp_path):
    folder = write_bundle(tmp_path, "v9", backbones=("resnet50",))
    pred = TorchPredictor(folder, device="cpu")
    imgs = [pad_resize(Image.new("RGB", (120, 90), c)) for c in [(200, 120, 120), (90, 120, 200)]]
    out = pred.predict(imgs)
    assert len(out) == 2
    for o in out:
        assert o.probs.shape == (5,) and abs(o.probs.sum() - 1) < 1e-5
        assert o.cam is not None and o.cam.shape == (224, 224)


def test_bundle_4_kelas_metaplastic_nol(tmp_path):
    folder = write_bundle(tmp_path, "v3x", versi=3)
    out = TorchPredictor(folder, device="cpu").predict([pad_resize(Image.new("RGB", (64, 64), (180, 90, 90)))])
    assert out[0].probs[2] == 0 and abs(out[0].probs.sum() - 1) < 1e-5


def test_ensemble_rata_rata(tmp_path):
    folder = write_bundle(tmp_path, "v4", backbones=("effnet_b0", "resnet50"))
    pred = TorchPredictor(folder, device="cpu")
    assert pred.name == "S4_ensemble" and set(pred.models) == {"effnet_b0", "resnet50"}
    assert pred.predict([pad_resize(Image.new("RGB", (64, 64), (180, 90, 90)))])[0].probs.shape == (5,)


@pytest.mark.skipif(not SMEAR[0].is_file(), reason="gambar contoh frontend tidak ditemukan")
@pytest.mark.parametrize("path", SMEAR)
def test_deteksi_sel_di_gambar_contoh(path):
    with Image.open(path) as f:
        img = f.convert("RGB")
    cells = detect_cells(img, max_cells=30)
    assert 5 <= len(cells) <= 30
    for c in cells:
        assert 3.0 <= c["size"] <= 30.0
        half_x, half_y = c["size"] / 2, c["size"] / 2 * img.width / img.height
        assert half_x - 0.01 <= c["x"] <= 100 - half_x + 0.01
        assert half_y - 0.01 <= c["y"] <= 100 - half_y + 0.01


def test_deteksi_gambar_kosong():
    assert detect_cells(Image.new("RGB", (1200, 900), (235, 232, 228))) == []


def _png(w, h, color=(120, 80, 160)):
    buf = io.BytesIO()
    img = Image.new("RGB", (w, h), color)
    img.putpixel((1, 1), (0, 0, 0))
    img.save(buf, "PNG")
    return buf.getvalue()


def test_cek_upload():
    ok = check_upload("a.png", _png(1200, 900), max_mb=20, min_side=1024, sharp_min=5)
    assert ok.valid and not ok.sharp          # gambar polos = buram, tapi tetap boleh (peringatan)
    small = check_upload("a.png", _png(500, 400), max_mb=20, min_side=1024, sharp_min=5)
    assert not small.valid and "Resolusi terlalu kecil" in small.reason
    gif = check_upload("a.gif", b"GIF89a....", max_mb=20, min_side=1024, sharp_min=5)
    assert not gif.valid and "Format tidak didukung" in gif.reason
    fake = check_upload("a.jpg", b"bukan gambar sama sekali", max_mb=20, min_side=1024, sharp_min=5)
    assert not fake.valid and "rusak" in fake.reason
    big = check_upload("a.png", b"0" * (1024 * 1024 + 10), max_mb=1, min_side=1024, sharp_min=5)
    assert not big.valid and "melebihi 1 MB" in big.reason
