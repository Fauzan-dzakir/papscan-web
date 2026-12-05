"""Memuat model hasil training Colab dan menjalankan prediksi + Grad-CAM.

Satu "bundle" = satu folder di backend/models/<versi>/ berisi:
  bundle.json                 dibuat oleh tools/import_model.py
  S2_<backbone>_final.pt      state_dict PyTorch dari notebook 03 (satu atau lebih)
  S3_<backbone>_<clf>.joblib  (opsional) pipeline scikit-learn S3 dari notebook 03
Skenario yang bisa dipakai di web: S2 (satu CNN), S4 (rata-rata beberapa CNN), S3 (fitur CNN + SVM/LogReg).
S1 tidak bisa: butuh kontur nukleus/sitoplasma buatan ahli (.dat) yang tidak ada di gambar dokter.
"""
from __future__ import annotations

import hashlib
import json
import logging
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Protocol

import numpy as np
from PIL import Image

from ..labels import CELL_TYPES
from .preprocess import IMG_SIZE, to_array

log = logging.getLogger("papscan.model")
BACKBONES = ("effnet_b0", "resnet50", "densenet121")


@dataclass
class CellPrediction:
    probs: np.ndarray          # probabilitas per kelas, urutan CELL_TYPES (5), jumlah = 1
    cam: np.ndarray | None     # Grad-CAM 224×224, nilai 0–1


class Predictor(Protocol):
    mode: str                  # "model" atau "demo"
    version: str
    name: str
    threshold_abnormal: float | None
    accuracy: float | None

    def predict(self, imgs224: list[Image.Image]) -> list[CellPrediction]: ...
    def info(self) -> dict[str, Any]: ...


class BundleError(Exception):
    pass


def read_bundle(folder: Path) -> dict[str, Any]:
    """Baca dan cek bundle.json. Error berbahasa Indonesia supaya mudah diperbaiki admin."""
    f = folder / "bundle.json"
    if not f.is_file():
        raise BundleError(f"bundle.json tidak ada di {folder}")
    try:
        meta = json.loads(f.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        raise BundleError(f"bundle.json rusak: {e}") from e
    for key in ("version", "model", "classes", "weights"):
        if key not in meta:
            raise BundleError(f"bundle.json tidak punya kolom '{key}'")
    classes = meta["classes"]
    if [c for c in CELL_TYPES if c in classes] != classes:
        raise BundleError(f"Urutan/ nama kelas tidak dikenal: {classes}")
    for bb, wf in meta["weights"].items():
        if bb not in BACKBONES:
            raise BundleError(f"Backbone tidak dikenal: {bb}")
        if not (folder / wf).is_file() or Path(wf).name != wf:
            raise BundleError(f"File bobot {wf} tidak ditemukan di bundle")
    if meta.get("img_size", IMG_SIZE) != IMG_SIZE:
        raise BundleError("img_size harus 224 (sesuai notebook 01)")
    return meta


def build_model(backbone: str, n_classes: int):
    """Arsitektur sama dengan buat_model() di notebook 03 (tanpa unduh bobot ImageNet)."""
    from torch import nn
    from torchvision import models
    if backbone == "effnet_b0":
        m = models.efficientnet_b0(weights=None)
        m.classifier[1] = nn.Linear(m.classifier[1].in_features, n_classes)
    elif backbone == "resnet50":
        m = models.resnet50(weights=None)
        m.fc = nn.Linear(m.fc.in_features, n_classes)
    elif backbone == "densenet121":
        m = models.densenet121(weights=None)
        m.classifier = nn.Linear(m.classifier.in_features, n_classes)
    else:
        raise BundleError(f"Backbone tidak dikenal: {backbone}")
    return m


def head_module(model, backbone: str):
    return model.fc if backbone == "resnet50" else model.classifier


def plan_model(meta: dict[str, Any], override: str = "") -> tuple[str, list[str], str | None]:
    """Tentukan model yang dipakai → (nama, daftar backbone, file pipeline S3 atau None)."""
    name = override or meta["model"]
    available = list(meta["weights"])
    if name.startswith("S2_"):
        bb = name[3:]
        if bb not in available:
            raise BundleError(f"{name} butuh bobot {bb}, tidak ada di bundle ini")
        return name, [bb], None
    if name == "S4_ensemble":
        if len(available) < 2:
            raise BundleError("S4_ensemble butuh minimal 2 backbone di bundle")
        return name, available, None
    if name.startswith("S3_"):
        bb = name[3:].rsplit("_", 1)[0]
        pipe = meta.get("s3_pipeline")
        if bb not in available or not pipe:
            raise BundleError(f"{name} butuh bobot {bb} dan file pipeline S3 di bundle")
        return name, [bb], pipe
    raise BundleError(f"Model {name} tidak bisa dipakai di web (S1 butuh kontur buatan ahli)")


class TorchPredictor:
    mode = "model"

    def __init__(self, folder: Path, device: str = "auto", threads: int = 0, override: str = ""):
        import torch
        meta = read_bundle(folder)
        self.meta = meta
        self.folder = folder
        self.version: str = meta["version"]
        self.classes: list[str] = meta["classes"]
        self.name, self.backbones, pipe_file = plan_model(meta, override)
        if self.name == meta["model"]:
            self.threshold_abnormal = meta.get("threshold_abnormal")
        else:
            self.threshold_abnormal = meta.get("thresholds", {}).get(self.name)
        metrics = meta.get("metrics") or {}
        self.accuracy = metrics.get("accuracy")
        if threads > 0:
            torch.set_num_threads(threads)
        self.device = torch.device("cuda" if device in ("auto", "cuda") and torch.cuda.is_available() else "cpu")
        self.models = {}
        for bb in self.backbones:
            m = build_model(bb, len(self.classes))
            state = torch.load(folder / meta["weights"][bb], map_location="cpu", weights_only=True)
            m.load_state_dict(state)
            m.requires_grad_(False)                      # inferensi saja: Grad-CAM tidak butuh gradien bobot
            self.models[bb] = m.eval().to(self.device)
        self.pipeline = None
        if pipe_file:
            import joblib   # file pickle: hanya muat bundle yang Anda buat sendiri
            self.pipeline = joblib.load(folder / pipe_file)
        cam_bb = meta.get("cam_backbone")
        self.cam_backbone = cam_bb if cam_bb in self.models else self.backbones[0]
        self._lock = threading.Lock()
        log.info("model %s dimuat: %s (%s) di %s", self.version, self.name, ", ".join(self.backbones), self.device)

    def info(self) -> dict[str, Any]:
        return {"mode": self.mode, "version": self.version, "name": self.name, "backbones": self.backbones,
                "camBackbone": self.cam_backbone, "classes": self.classes, "device": str(self.device),
                "thresholdAbnormal": self.threshold_abnormal, "accuracy": self.accuracy}

    def _to_full(self, p: np.ndarray) -> np.ndarray:
        """Probabilitas kelas bundle → 5 kelas CELL_TYPES (model 4 kelas VERSI 3: metaplastic = 0)."""
        full = np.zeros(len(CELL_TYPES), dtype=np.float64)
        for j, c in enumerate(self.classes):
            full[CELL_TYPES.index(c)] = p[j]
        return full / max(full.sum(), 1e-12)

    def predict(self, imgs224: list[Image.Image]) -> list[CellPrediction]:
        import torch
        from .gradcam import grad_cam, target_layer
        if not imgs224:
            return []
        x = torch.from_numpy(np.stack([to_array(im) for im in imgs224])).to(self.device)
        with self._lock:
            with torch.no_grad():
                if self.pipeline is not None:
                    bb = self.backbones[0]
                    feats: list[torch.Tensor] = []
                    hook = head_module(self.models[bb], bb).register_forward_pre_hook(
                        lambda _m, inp: feats.append(inp[0].detach()))
                    try:
                        self.models[bb](x)
                    finally:
                        hook.remove()
                    f = feats[0].float().cpu().numpy().astype(np.float16).astype(np.float32)  # sama dengan notebook 03/06
                    probs = self.pipeline.predict_proba(f)
                else:
                    probs = np.mean([m(x).float().softmax(1).cpu().numpy() for m in self.models.values()], axis=0)
            targets = [int(i) for i in probs.argmax(1)]
            cam_model = self.models[self.cam_backbone]
            cams = grad_cam(cam_model, target_layer(cam_model, self.cam_backbone), x, targets)
        return [CellPrediction(self._to_full(probs[i]), cams[i]) for i in range(len(imgs224))]


class DemoPredictor:
    """Prediksi PURA-PURA, hanya untuk mencoba alur web sebelum bobot model dari Colab dipasang.

    Hasilnya acak tapi tetap sama untuk crop yang sama. Semua hasil diberi label DEMO.
    Aktif hanya bila PAPSCAN_ALLOW_DEMO=1 dan belum ada model asli yang aktif.
    """
    mode = "demo"
    version = "demo"
    name = "DEMO (bukan model)"
    threshold_abnormal = None
    accuracy = None

    def info(self) -> dict[str, Any]:
        return {"mode": self.mode, "version": self.version, "name": self.name, "backbones": [],
                "camBackbone": None, "classes": CELL_TYPES, "device": "-",
                "thresholdAbnormal": None, "accuracy": None}

    def predict(self, imgs224: list[Image.Image]) -> list[CellPrediction]:
        out = []
        yy, xx = np.mgrid[0:IMG_SIZE, 0:IMG_SIZE]
        for im in imgs224:
            a = np.asarray(im.convert("RGB"), dtype=np.float32)
            seed = int(hashlib.sha256(a.tobytes()).hexdigest()[:8], 16)
            rng = np.random.default_rng(seed)
            probs = rng.dirichlet(np.full(len(CELL_TYPES), 0.5))
            gray = a.mean(axis=2)
            dark = gray <= np.percentile(gray, 10)          # area tergelap ≈ inti
            cy, cx = (np.argwhere(dark).mean(axis=0) if dark.any() else (IMG_SIZE / 2, IMG_SIZE / 2))
            sigma = IMG_SIZE * 0.18
            cam = np.exp(-(((xx - cx) ** 2 + (yy - cy) ** 2) / (2 * sigma ** 2))).astype(np.float32)
            out.append(CellPrediction(probs, cam))
        return out
