"""Rebuild CLIP text references from the pinned, locally downloaded text encoder.

Development only: numpy, onnxruntime and tokenizers. No training photos are read.
Run: python ml/build_object_anchors.py --assets .ml-data/semantic-gate
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--assets", type=Path, required=True)
    args = parser.parse_args()
    references = Path(__file__).resolve().parents[1] / "src/lib/potato-object-anchors.json"
    anchors = json.loads(references.read_text(encoding="utf-8"))
    expected = {
        "vision.onnx": anchors["visionSha256"],
        "text.onnx": "73baab855d406190da9faa498cfedf65f15cf309f4cc7385b7b032e6d08e5c3a",
        "tokenizer.json": "f7f3b7af117d467b58374797691a6438d3e6b9e9cef800dfd5dced7f697a90cd",
    }
    for name, digest in expected.items():
        if hashlib.sha256((args.assets / name).read_bytes()).hexdigest() != digest:
            raise ValueError(f"Wrong pinned asset: {name}")
    tokenizer = Tokenizer.from_file(str(args.assets / "tokenizer.json"))
    tokenizer.enable_padding(length=77, pad_id=49407, pad_token="<|endoftext|>")
    tokenizer.enable_truncation(max_length=77)
    prompts = [template.format(label) for label in anchors["labels"] for template in anchors["templates"]]
    ids = np.array([item.ids for item in tokenizer.encode_batch(prompts)], dtype=np.int64)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(args.assets / "text.onnx"), options, providers=["CPUExecutionProvider"])
    features = session.run(None, {"input_ids": ids})[0]
    features /= np.linalg.norm(features, axis=1, keepdims=True)
    features = features.reshape(len(anchors["labels"]), len(anchors["templates"]), -1).mean(axis=1)
    features /= np.linalg.norm(features, axis=1, keepdims=True)
    anchors["embeddings"] = np.round(features, 8).tolist()
    references.write_text(json.dumps(anchors, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Built {len(features)} text references. Retest before using changed references.")


if __name__ == "__main__":
    main()
