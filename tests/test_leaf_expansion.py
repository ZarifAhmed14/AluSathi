import csv
import importlib.util
import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
from PIL import Image

ML = Path(__file__).parents[1] / "ml"
sys.path.insert(0, str(ML))
spec = importlib.util.spec_from_file_location("expand_leaf_data", ML / "expand_leaf_data.py")
expansion = importlib.util.module_from_spec(spec)
spec.loader.exec_module(expansion)


class ExternalHoldout(unittest.TestCase):
    def test_external_copy_never_enters_training(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            data = np.random.default_rng(42).integers(0, 256, (64, 64, 3), dtype=np.uint8)
            Image.fromarray(data).save(root / "leaf.png")
            Image.fromarray(np.flip(data, axis=1)).save(root / "other.png")
            common = dict(source="test-source", license="CC BY 4.0", source_path="leaf.png")
            rows = [dict(common, path="leaf.png", label="potato_plant", split="train", group="train-copy"),
                    dict(common, path="other.png", label="other_plant", split="train", group="other")]
            external = [dict(common, path="leaf.png", label="potato_plant", split="external_test", group="external")]
            expansion.write_manifest(root / "supplementary.csv", rows)
            expansion.write_manifest(root / "external.csv", external)
            previous = expansion.ROOT
            try:
                expansion.ROOT = root
                expansion.merge([root / "external.csv"])
            finally:
                expansion.ROOT = previous
            with (root / "curated/manifest.csv").open() as handle:
                training = list(csv.DictReader(handle))
            with (root / "curated/external-manifest.csv").open() as handle:
                holdout = list(csv.DictReader(handle))
            self.assertEqual(len(holdout), 1)
            self.assertEqual(len(training), 1)
            self.assertEqual(training[0]["label"], "other_plant")
            audit = json.loads((root / "curated/audit.json").read_text())
            self.assertEqual(audit["dropped"]["duplicate_or_near_duplicate"], 1)


if __name__ == "__main__":
    unittest.main()
