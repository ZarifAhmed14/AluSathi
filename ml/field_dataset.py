"""Validate reviewed, group-separated field images before candidate training."""
import csv
import hashlib
from collections import Counter, defaultdict
from pathlib import Path
from PIL import Image, ImageOps

FIELDS = ("file", "label", "split", "source", "specimen_id", "session_id", "phone_id",
          "location", "lighting", "background", "reviewer", "review_status", "parent_file")


def load_field_manifest(root: Path, manifest: Path, class_names: list[str]):
    root = root.resolve()
    with manifest.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if not set(FIELDS).issubset(reader.fieldnames or []):
            raise ValueError("Field manifest must include: " + ", ".join(FIELDS))
        rows = list(reader)
    if not rows:
        raise ValueError("No reviewed field images supplied")
    groups, pixels, files = {}, {}, {}
    splits = {key: [] for key in ("train", "val", "test")}
    slices = defaultdict(Counter)
    for row in rows:
        if any(not isinstance(row.get(key), str) or len(row[key]) > 500 or (key != "parent_file" and not row[key].strip()) for key in FIELDS):
            raise ValueError("Missing or oversized field metadata")
        if row["review_status"] != "expert_reviewed":
            raise ValueError("Unreviewed labels cannot enter field training or evaluation")
        if row["split"] not in splits or row["label"] not in class_names:
            raise ValueError("Unsupported split or label")
        path = (root / row["file"]).resolve()
        if not path.is_relative_to(root) or not path.is_file():
            raise ValueError("Image path must exist inside the dataset root")
        if path in files:
            raise ValueError("Repeated image path")
        files[path] = row
        # A specimen cannot move splits by changing its phone, location or source.
        for key in ("specimen_id", "session_id"):
            identity = (key, row[key].strip())
            if identity in groups and groups[identity] != row["split"]:
                raise ValueError(key + " appears in multiple splits")
            groups[identity] = row["split"]
        with Image.open(path) as image:
            image = ImageOps.exif_transpose(image).convert("RGB")
            digest = hashlib.sha256(str(image.size).encode() + image.tobytes()).hexdigest()
        if digest in pixels:
            raise ValueError("Duplicate image pixels: " + row["file"])
        pixels[digest] = row["split"]
        row["sha256_pixels"] = digest
        splits[row["split"]].append((path, class_names.index(row["label"])))
        for key in ("label", "source", "phone_id", "location", "lighting", "background"):
            slices[row["split"] + "/" + key][row[key]] += 1
    for path, row in files.items():
        if row["parent_file"]:
            parent = files.get((root / row["parent_file"]).resolve())
            if not parent or any(parent[key] != row[key] for key in ("split", "specimen_id", "session_id", "label")):
                raise ValueError("Derived views must stay with their original image and label")
    for split, samples in splits.items():
        if set(label for _, label in samples) != set(range(len(class_names))):
            raise ValueError("Every class needs reviewed examples in " + split)
    audit = {"images": len(rows), "splits": {key: len(value) for key, value in splits.items()},
             "manifest_sha256": hashlib.sha256(manifest.read_bytes()).hexdigest(),
             "image_set_sha256": hashlib.sha256("\n".join(sorted(pixels)).encode()).hexdigest(),
             "slice_counts": {key: dict(value) for key, value in slices.items()},
             "review_status": "Recorded expert review; reviewer identity not independently verified",
             "field_validated": False}
    return splits["train"], splits["val"], splits["test"], rows, audit


def grouped_field_metrics(records):
    results = {}
    for key in ("actual", "phone_id", "location", "lighting", "background"):
        groups = defaultdict(list)
        for row in records: groups[row[key]].append(row)
        results[key] = {}
        for name, group in groups.items():
            accepted = [row for row in group if not row["rejected"]]
            results[key][name] = {"images": len(group), "accuracy": sum(row["correct"] for row in group) / len(group),
                                  "accepted": len(accepted), "coverage": len(accepted) / len(group),
                                  "accepted_accuracy": sum(row["correct"] for row in accepted) / len(accepted) if accepted else None}
    return results
