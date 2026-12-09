"""Fit temperature using separate labelled scores; never train or change a model.

Input JSON: modelSha256, classes, trainingGroups, calibration and test.
Each score row has id, group, label (class name), and logits (raw scores).
Use verified labels and original specimen/session groups. The output is a new
policy file; it is not installed into the application automatically.
"""
import argparse
import hashlib
import json
import math
from pathlib import Path

try:
    from ml.scan_policy import POLICY, probabilities
except ModuleNotFoundError:
    from scan_policy import POLICY, probabilities


def validate(data, model_sha256, task):
    expected = {"presence": ["not_potato", "potato"], "variety": ["diamant", "asterix"],
                "leaf": ["early_blight", "healthy", "late_blight"],
                "leaf-server": ["early_blight", "healthy", "late_blight"]}[task]
    if data.get("modelSha256") != model_sha256 or data.get("classes") != expected:
        raise ValueError("Wrong model hash or class order")
    groups = set(data.get("trainingGroups", []))
    if not groups:
        raise ValueError("Training specimen/session groups are required to check separation")
    ids = set()
    for split in ("calibration", "test"):
        rows = data.get(split, [])
        if not rows or {r["label"] for r in rows} != set(expected):
            raise ValueError(f"{split} needs labelled examples of every class")
        split_groups = set()
        for row in rows:
            if (not row.get("id") or not row.get("group") or row["id"] in ids
                    or row["group"] in groups or len(row["logits"]) != len(expected)):
                raise ValueError("Missing provenance, overlapping rows/groups, or wrong logits")
            probabilities(row["logits"])
            ids.add(row["id"])
            split_groups.add(row["group"])
        groups.update(split_groups)


def metrics(rows, classes, temperature):
    bins = [[] for _ in range(10)]
    nll = brier = correct = 0
    for row in rows:
        raw = [(x - max(row["logits"])) / temperature for x in row["logits"]]
        scores = probabilities(raw)
        actual = classes.index(row["label"])
        best = max(range(len(scores)), key=scores.__getitem__)
        confidence = scores[best]
        hit = best == actual
        correct += hit
        nll -= math.log(max(scores[actual], 1e-15))
        brier += sum((p - (i == actual)) ** 2 for i, p in enumerate(scores))
        bins[min(9, int(confidence * 10))].append((confidence, hit))
    ece = sum(abs(sum(p for p, _ in group) - sum(hit for _, hit in group)) for group in bins) / len(rows)
    return {"samples": len(rows), "nll": nll / len(rows), "brier": brier / len(rows),
            "ece": ece, "accuracy": correct / len(rows)}


def fit(data, model_sha256, task):
    validate(data, model_sha256, task)
    classes, rows = data["classes"], data["calibration"]
    # Search a scalar only on calibration rows; final test rows never select it.
    temperatures = [math.exp(-3 + i * 0.025) for i in range(241)]
    temperature = min(temperatures, key=lambda t: metrics(rows, classes, t)["nll"])
    return {"temperature": temperature, "modelSha256": model_sha256,
            "calibrationSamples": len(rows), "evaluation": metrics(data["test"], classes, temperature),
            "uncalibratedEvaluation": metrics(data["test"], classes, 1),
            "fieldValidated": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--scores", type=Path, required=True)
    parser.add_argument("--model", type=Path, required=True)
    parser.add_argument("--task", choices=("presence", "variety", "leaf", "leaf-server"), required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    if args.output.exists():
        raise ValueError("Choose a new output path; existing policies are not overwritten")
    data = json.loads(args.scores.read_text(encoding="utf-8"))
    result = fit(data, hashlib.sha256(args.model.read_bytes()).hexdigest(), args.task)
    policy = json.loads(json.dumps(POLICY))
    if args.task == "leaf-server":
        policy["leaf"]["serverCalibration"] = result
    else:
        policy[args.task]["calibration"] = result
    args.output.write_text(json.dumps(policy, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    main()
