"""Train isolated image classifiers from an attributed, split-locked CSV.

CSV columns: path,label,split,source,license,group. Paths are relative to CSV.
Each physical specimen/leaf must stay in one split when its identity is known.
"""
import argparse
import csv
import hashlib
import json
from collections import Counter
from pathlib import Path

import numpy as np
import onnx
import torch
from PIL import Image, ImageOps
from torch.utils.data import DataLoader, Dataset
from torchvision import models, transforms


def load_rows(manifest):
    root = manifest.parent.resolve()
    rows, pixels, groups = [], {}, {}
    with manifest.open(encoding="utf-8-sig", newline="") as handle:
        for row in csv.DictReader(handle):
            if any(not row.get(key) for key in ("path", "label", "split", "source", "license", "group")):
                raise ValueError("Incomplete attribution or split metadata")
            path = (root / row["path"]).resolve()
            if not path.is_relative_to(root) or not path.is_file():
                raise ValueError("Photo must exist inside the manifest directory")
            if row["split"] not in ("train", "val", "test"):
                raise ValueError("Unsupported split")
            if row["license"].lower() in ("unknown", "none", "unlicensed"):
                raise ValueError("Image rights required")
            with Image.open(path) as raw:
                image = ImageOps.exif_transpose(raw).convert("RGB")
                digest = hashlib.sha256(str(image.size).encode() + image.tobytes()).hexdigest()
            group = (row["source"], row["group"])
            if group in groups and groups[group] != row["split"]:
                raise ValueError("Group crosses splits")
            groups[group] = row["split"]
            if digest in pixels:
                if pixels[digest] != (row["split"], row["label"]):
                    raise ValueError("Identical pixels cross splits or labels")
                continue
            pixels[digest] = row["split"], row["label"]
            rows.append({**row, "file": path})
    classes = sorted({row["label"] for row in rows})
    for split in ("train", "val", "test"):
        if {row["label"] for row in rows if row["split"] == split} != set(classes):
            raise ValueError(f"Every class needs {split} photos")
    return rows, classes


class Photos(Dataset):
    def __init__(self, rows, classes, training):
        self.rows, self.classes = rows, classes
        steps = [transforms.RandomResizedCrop(224, scale=(.75, 1)), transforms.RandomHorizontalFlip(),
                 transforms.ColorJitter(.15, .15, .1)] if training else [transforms.Resize((224, 224))]
        self.transform = transforms.Compose(steps + [transforms.ToTensor(),
            transforms.Normalize([.485, .456, .406], [.229, .224, .225])])

    def __len__(self):
        return len(self.rows)

    def __getitem__(self, index):
        row = self.rows[index]
        with Image.open(row["file"]) as image:
            return self.transform(ImageOps.exif_transpose(image).convert("RGB")), self.classes.index(row["label"])


def train(args):
    torch.manual_seed(42)
    torch.set_num_threads(4)
    rows, classes = load_rows(args.manifest)
    args.output.mkdir(parents=True, exist_ok=False)
    loaders = {split: DataLoader(Photos([r for r in rows if r["split"] == split], classes, split == "train"),
               batch_size=32, shuffle=split == "train") for split in ("train", "val", "test")}
    model = models.mobilenet_v3_small(weights=models.MobileNet_V3_Small_Weights.DEFAULT)
    for parameter in model.features.parameters():
        parameter.requires_grad = False
    for block in model.features[-6:]:
        for parameter in block.parameters():
            parameter.requires_grad = True
    model.classifier[3] = torch.nn.Linear(model.classifier[3].in_features, len(classes))
    if args.initial_checkpoint:
        checkpoint = torch.load(args.initial_checkpoint, map_location="cpu", weights_only=True)
        if checkpoint["classes"] != classes:
            raise ValueError("Initial checkpoint classes differ from the manifest")
        model.load_state_dict(checkpoint["state_dict"])
    counts = Counter(r["label"] for r in rows if r["split"] == "train")
    loss_fn = torch.nn.CrossEntropyLoss(weight=torch.tensor([1 / counts[c] for c in classes]))
    optimizer = torch.optim.AdamW(filter(lambda p: p.requires_grad, model.parameters()), lr=.0001)

    def evaluate(split):
        model.eval()
        matrix = np.zeros((len(classes), len(classes)), dtype=int)
        with torch.inference_mode():
            for batch, labels in loaders[split]:
                for actual, predicted in zip(labels.tolist(), model(batch).argmax(1).tolist()):
                    matrix[actual, predicted] += 1
        recalls = np.diag(matrix) / matrix.sum(1)
        return {"accuracy": float(np.trace(matrix) / matrix.sum()), "balanced_accuracy": float(recalls.mean()),
                "confusion_matrix": matrix.tolist(), "recall": dict(zip(classes, recalls.tolist()))}

    print("Classes:", classes, "counts:", dict(Counter((r["split"], r["label"]) for r in rows)), flush=True)
    best, state = -1, None
    for epoch in range(args.epochs):
        model.train()
        for batch_index, (batch, labels) in enumerate(loaders["train"], 1):
            optimizer.zero_grad(set_to_none=True)
            loss_fn(model(batch), labels).backward()
            optimizer.step()
            if batch_index % 50 == 0:
                print(f"Epoch {epoch + 1}/{args.epochs}: batch {batch_index}/{len(loaders['train'])}", flush=True)
        result = evaluate("val")
        print(f"Epoch {epoch + 1}/{args.epochs}: {result}", flush=True)
        if result["balanced_accuracy"] > best:
            best = result["balanced_accuracy"]
            state = {k: v.detach().clone() for k, v in model.state_dict().items()}
            torch.save({"state_dict": state, "classes": classes}, args.output / "model.pt")
    model.load_state_dict(state)
    report = {"classes": classes, "manifest": str(args.manifest),
              "initial_checkpoint": str(args.initial_checkpoint) if args.initial_checkpoint else "ImageNet MobileNetV3-Small",
              "validation_balanced_accuracy": best,
              "test": evaluate("test"), "field_validated": False,
              "limitations": "Source labels; grouping strength depends on source metadata. Scores are dataset results."}
    (args.output / "metrics.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    model.eval()
    torch.onnx.export(model, torch.zeros(1, 3, 224, 224), args.output / "model.onnx",
                      input_names=["image"], output_names=["logits"], opset_version=17, dynamo=False)
    onnx.checker.check_model(str(args.output / "model.onnx"))
    (args.output / "model.json").write_text(json.dumps({"model": "model.onnx", "classes": classes,
        "input": "RGB float32 NCHW 1x3x224x224, ImageNet mean/std", "field_validated": False}), encoding="utf-8")
    print(json.dumps(report), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=8)
    parser.add_argument("--initial-checkpoint", type=Path)
    args = parser.parse_args()
    if args.epochs < 1:
        parser.error("epochs must be positive")
    train(args)
