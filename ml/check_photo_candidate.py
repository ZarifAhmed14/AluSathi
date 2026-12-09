"""Check exported inference parity and report unsupported-variety scores."""
import argparse
import io
import json
import random
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import onnxruntime as ort
import torch
from PIL import Image, ImageOps
from torchvision import models


def pixels(image):
    rgb = ImageOps.exif_transpose(image).convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
    array = np.asarray(rgb, dtype=np.float32).transpose(2, 0, 1) / 255
    return ((array - np.array([.485, .456, .406], np.float32)[:, None, None]) /
            np.array([.229, .224, .225], np.float32)[:, None, None])[None]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--unknown-variety", action="store_true")
    args = parser.parse_args()
    torch.set_num_threads(2)
    checkpoint = torch.load(args.candidate / "model.pt", map_location="cpu", weights_only=True)
    model = models.mobilenet_v3_small(weights=None)
    model.classifier[3] = torch.nn.Linear(model.classifier[3].in_features, len(checkpoint["classes"]))
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    session = ort.InferenceSession(str(args.candidate / "model.onnx"), sess_options=options,
                                  providers=["CPUExecutionProvider"])
    inputs = np.random.default_rng(42).normal(size=(1, 3, 224, 224)).astype(np.float32)
    with torch.inference_mode():
        expected = model(torch.from_numpy(inputs)).numpy()
    actual = session.run(None, {"image": inputs})[0]
    np.testing.assert_allclose(actual, expected, atol=.0001, rtol=.0001)
    report = {"onnx_pytorch_parity_passed": True, "max_logit_error": float(np.max(np.abs(actual - expected)))}
    if args.unknown_variety:
        scores, guesses = [], []
        with ZipFile(".ml-data/variety/bogura.zip") as package:
            names = sorted(n for n in package.namelist() if n.startswith("Rumana__") and n.lower().endswith(".jpg"))
            names = random.Random(42).sample(names, min(100, len(names)))
            for name in names:
                with Image.open(io.BytesIO(package.read(name))) as image:
                    logits = session.run(None, {"image": pixels(image)})[0][0]
                probability = np.exp(logits - logits.max())
                probability /= probability.sum()
                scores.append(float(probability.max()))
                guesses.append(checkpoint["classes"][int(probability.argmax())])
        report["unknown_rumana"] = {"photos": len(scores), "source": "rgn2d2jb7f/1",
            "scope": "Unsupported same-source variety, not an independent unknown-object test",
            "incorrectly_confident_at_0_95": sum(s >= .95 for s in scores),
            "mean_max_softmax": float(np.mean(scores)),
            "warning": "Confidence thresholds alone cannot establish variety identity or reliable unknown rejection."}
    (args.candidate / "export-check.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
