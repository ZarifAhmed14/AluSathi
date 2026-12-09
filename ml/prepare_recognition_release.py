"""Calibrate recognition on validation only; reserve test results for reporting."""
import argparse
import csv
import hashlib
import io
import json
import random
from collections import defaultdict
from pathlib import Path
from zipfile import ZipFile

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, numpy_helper
from PIL import Image
from scipy.special import expit, softmax
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from check_photo_candidate import pixels

ROOT = Path(".ml-data/candidates/recognition-release-20261206")


def session(path):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    return ort.InferenceSession(str(path), sess_options=options, providers=["CPUExecutionProvider"])


def summary(rows, scores, threshold):
    result = {}
    for source in sorted({r["source"] for r in rows}):
        indices = [i for i, r in enumerate(rows) if r["source"] == source]
        positives = [i for i in indices if rows[i]["label"] == "potato_plant"]
        negatives = [i for i in indices if rows[i]["label"] != "potato_plant"]
        result[source] = {"potato_photos": len(positives), "potato_accepted": sum(float(scores[i]) >= threshold for i in positives),
            "other_photos": len(negatives), "other_falsely_accepted": sum(float(scores[i]) >= threshold for i in negatives)}
    return result


def leaf():
    source = Path(".ml-data/candidates/potato-plant-expanded-20261206/model.onnx")
    engine = session(source)
    root = Path(".ml-data/plant-expanded/curated")
    rows = list(csv.DictReader((root / "manifest.csv").open()))
    rows += list(csv.DictReader((root / "external-manifest.csv").open()))
    rows = [r for r in rows if r["split"] in ("val", "test", "external_test")]
    values = []
    for index, row in enumerate(rows):
        with Image.open(root / row["path"]) as image:
            logits = engine.run(None, {"image": pixels(image)})[0][0]
        values.append(float(softmax(logits)[1]))
        if index % 500 == 0:
            print("Leaf calibration/evaluation", index, "/", len(rows), flush=True)
    scores = np.array(values)
    val_indices = [i for i, r in enumerate(rows) if r["split"] == "val"]
    threshold = .5
    for source_name in sorted({rows[i]["source"] for i in val_indices}):
        negatives = [scores[i] for i in val_indices if rows[i]["source"] == source_name and rows[i]["label"] != "potato_plant"]
        if negatives:
            values = sorted(negatives, reverse=True)
            allowed = int(.02 * len(values))
            threshold = max(threshold, float(np.nextafter(values[allowed], np.inf)))
    report = {"threshold": threshold, "selection": "Validation only: <=2% false acceptance per negative source; maximize sensitivity.",
        "counts": dict((split, sum(r["split"] == split for r in rows)) for split in ("val", "test", "external_test")),
        "test_at_0_5": summary([r for r in rows if r["split"] != "val"], scores[[r["split"] != "val" for r in rows]], .5),
        "test_at_selected_threshold": summary([r for r in rows if r["split"] != "val"], scores[[r["split"] != "val" for r in rows]], threshold)}
    (ROOT / "leaf-calibration.json").write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2), flush=True)


def variety():
    source = Path(".ml-data/candidates/three-varieties-20261206/model.onnx")
    model = onnx.load(source)
    feature = "/Flatten_output_0"
    model.graph.output.append(helper.make_tensor_value_info(feature, onnx.TensorProto.FLOAT, [1, 576]))
    encoder = ROOT / "variety-encoder.onnx"
    onnx.save(model, encoder)
    engine = session(encoder)
    root = Path(".ml-data/three-varieties")
    rows = list(csv.DictReader((root / "manifest.csv").open()))
    for row in rows:
        row["file"] = str(root / row["path"])
        row["known"] = 1
    rng = random.Random(42)
    with ZipFile(".ml-data/variety/bogura.zip") as archive:
        names = sorted(n for n in archive.namelist() if n.startswith("Rumana__") and n.lower().endswith(".jpg"))
        previously_inspected = set(rng.sample(names, min(100, len(names))))
        groups = defaultdict(list)
        for name in names:
            digits = "".join(c for c in Path(name).stem if c.isdigit())
            groups[(name.split("/")[0], digits[:11])].append(name)
        for group, files in sorted(groups.items()):
            group_id = "/".join(group)
            number = int(hashlib.sha256(group_id.encode()).hexdigest()[:8], 16) % 10
            split = "test" if number < 2 or previously_inspected.intersection(files) else "val" if number < 4 else "train"
            for name in files:
                rows.append(dict(label="unknown", split=split, source="bogura-rumana", archive_name=name, group=group_id, known=0))
        features, logits = [], []
        for index, row in enumerate(rows):
            data = io.BytesIO(archive.read(row["archive_name"])) if row.get("archive_name") else row["file"]
            with Image.open(data) as image:
                output, hidden = engine.run(["logits", feature], {"image": pixels(image)})
            logits.append(output[0]); features.append(hidden[0])
            if index % 500 == 0:
                print("Variety features", index, "/", len(rows), flush=True)
    features, probabilities = np.asarray(features), softmax(np.asarray(logits), axis=1)
    labels = np.array([r["known"] for r in rows])
    masks = {split: np.array([r["split"] == split for r in rows]) for split in ("train", "val", "test")}
    scaler = StandardScaler().fit(features[masks["train"]])
    best = None
    for strength in (.01, .1, 1):
        head = LogisticRegression(C=strength, class_weight="balanced", max_iter=1000, random_state=42)
        head.fit(scaler.transform(features[masks["train"]]), labels[masks["train"]])
        scores = head.predict_proba(scaler.transform(features))[:, 1]
        negatives = sorted(scores[masks["val"] & (labels == 0)], reverse=True)
        if not negatives:
            raise ValueError("Unknown validation photos are required")
        threshold = max(.5, float(np.nextafter(negatives[int(.02 * len(negatives))], np.inf)))
        accepted = (scores >= threshold) & (probabilities.max(1) >= .85)
        recalls = [accepted[masks["val"] & np.array([r["label"] == name for r in rows])].mean() for name in ("asterix", "diamant", "lal_pakri")]
        quality = (min(recalls), float(np.mean(recalls)))
        if best is None or quality > best[0]:
            best = quality, head, threshold, accepted, scores
    quality, head, threshold, accepted, scores = best
    weights = (head.coef_[0] / scaler.scale_).astype(np.float32)
    bias = np.float32(head.intercept_[0] - weights @ scaler.mean_)
    release = onnx.load(source)
    release.graph.initializer.extend([numpy_helper.from_array(weights[None], "known.weight"), numpy_helper.from_array(np.array([bias]), "known.bias")])
    release.graph.node.append(helper.make_node("Gemm", [feature, "known.weight", "known.bias"], ["known_logit"], transB=1))
    release.graph.output.append(helper.make_tensor_value_info("known_logit", onnx.TensorProto.FLOAT, [1, 1]))
    onnx.checker.check_model(release)
    onnx.save(release, ROOT / "potato_variety.onnx")
    engine = session(ROOT / "potato_variety.onnx")
    report = {"known_threshold": threshold, "class_threshold": .85, "scope": "Known-vs-Rumana rejection; cannot guarantee detection of every unknown variety. No Hagrai training data.", "test": {}}
    for label in ("asterix", "diamant", "lal_pakri", "unknown"):
        mask = masks["test"] & np.array([r["label"] == label for r in rows])
        report["test"][label] = {"photos": int(mask.sum()), "accepted": int(accepted[mask].sum())}
    (ROOT / "variety-rejection.json").write_text(json.dumps(report, indent=2))
    (ROOT / "potato_variety.json").write_text(json.dumps({"model": "potato_variety.onnx", "classes": ["asterix", "diamant", "lal_pakri"],
        "knownThreshold": threshold, "classThreshold": .85, "pendingClasses": ["hagrai"], "field_validated": False}, indent=2))
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("task", choices=("leaf", "variety"))
    args = parser.parse_args()
    ROOT.mkdir(parents=True, exist_ok=True)
    leaf() if args.task == "leaf" else variety()
