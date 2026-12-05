"""Grad-CAM tanpa paket tambahan.

Layer target sama dengan notebook 05: ResNet50 → layer4[-1]; EfficientNet-B0 dan DenseNet121 → features[-1].
Hasilnya sama dengan pustaka pytorch-grad-cam yang dipakai di notebook 05 (aktivasi layer target dibobot
rata-rata gradiennya per kanal), tetapi graf gradien baru dimulai di layer target: bagian jaringan sebelumnya
tidak menyimpan aktivasi dan backward hanya melewati kepala model (pooling + linear). Jauh lebih hemat RAM
dan lebih cepat; kesetaraannya dicek di tests/test_ml.py.
"""
from __future__ import annotations

import numpy as np
import torch
import torch.nn.functional as F
from torch import nn


def target_layer(model: nn.Module, backbone: str) -> nn.Module:
    if backbone == "resnet50":
        return model.layer4[-1]
    return model.features[-1]   # effnet_b0, densenet121


def grad_cam(model: nn.Module, layer: nn.Module, x: torch.Tensor, targets: list[int]) -> np.ndarray:
    """Peta Grad-CAM untuk kelas `targets[i]` pada citra `x[i]`. Hasil (B, H, W), nilai 0–1.

    Model harus dalam mode eval: BatchNorm tidak mencampur sampel, jadi satu backward
    untuk seluruh batch tetap memberi gradien yang benar per citra. Bobot sebaiknya dibekukan
    (requires_grad=False, seperti di TorchPredictor) supaya bagian sebelum layer target tidak dicatat autograd.
    """
    store: dict[str, torch.Tensor] = {}

    def fwd_hook(_module, _inp, out):
        # Keluaran layer target diganti tensor daun yang butuh gradien: graf autograd dimulai di sini.
        # Yang diteruskan salinannya, karena DenseNet menjalankan ReLU inplace setelah features[-1].
        act = out.detach().requires_grad_(True)
        store["act"] = act
        return act.clone()

    handle = layer.register_forward_hook(fwd_hook)
    try:
        with torch.enable_grad():
            logits = model(x.detach())
            score = logits.gather(1, torch.tensor(targets, device=x.device).view(-1, 1)).sum()
            (grad,) = torch.autograd.grad(score, store["act"])
    finally:
        handle.remove()
    act = store["act"].detach()
    weights = grad.mean(dim=(2, 3), keepdim=True)              # rata-rata gradien per kanal
    cam = torch.relu((weights * act).sum(dim=1, keepdim=True))  # (B, 1, h, w)
    cam = F.interpolate(cam, size=x.shape[-2:], mode="bilinear", align_corners=False)[:, 0]
    cam = cam.cpu().numpy()
    lo = cam.reshape(len(cam), -1).min(1)[:, None, None]
    hi = cam.reshape(len(cam), -1).max(1)[:, None, None]
    return ((cam - lo) / np.maximum(hi - lo, 1e-8)).astype(np.float32)
