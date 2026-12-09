"""Compare old and expanded leaf models on identical reserved photographs."""
import argparse
import csv
import json
from collections import defaultdict
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image
from check_photo_candidate import pixels


def evaluate(manifests, models, output):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    sessions = {name: ort.InferenceSession(str(path), sess_options=options,
                providers=["CPUExecutionProvider"]) for name, path in models.items()}
    matrices = {name: defaultdict(lambda: np.zeros((2, 2), dtype=int)) for name in sessions}
    counts = defaultdict(int)
    for manifest in manifests:
        with manifest.open(encoding="utf-8-sig") as handle:
            for row in csv.DictReader(handle):
                if row["split"] not in ("test", "external_test"):
                    continue
                path = Path(row["path"])
                path = path if path.is_absolute() else manifest.parent / path
                with Image.open(path) as image:
                    data = pixels(image)
                actual = int(row["label"] == "potato_plant")
                source = row["source"]
                counts[source] += 1
                for name, session in sessions.items():
                    logits = session.run(None, {"image": data})[0][0]
                    predicted = int(np.argmax(logits))
                    matrices[name][source][actual, predicted] += 1
                    matrices[name]["all"][actual, predicted] += 1
    result = {"test_counts": dict(counts), "models": {}}
    for name, groups in matrices.items():
        result["models"][name] = {}
        for source, matrix in groups.items():
            result["models"][name][source] = {"photos": int(matrix.sum()),
                "accuracy": float(np.trace(matrix) / matrix.sum()),
                "potato_recall": float(matrix[1, 1] / matrix[1].sum()) if matrix[1].sum() else None,
                "other_leaf_false_positive_rate": float(matrix[0, 1] / matrix[0].sum()) if matrix[0].sum() else None,
                "confusion_matrix": matrix.tolist()}
    output.write_text(json.dumps(result, indent=2), encoding="utf-8")
    print(json.dumps(result, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--manifest", type=Path, action="append", required=True)
    parser.add_argument("--new", type=Path, required=True)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()
    evaluate(args.manifest, {"expanded": args.new, "baseline": args.baseline}, args.output)
