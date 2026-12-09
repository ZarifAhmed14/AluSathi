import csv
import importlib.util
import tempfile
import unittest
from pathlib import Path

from PIL import Image

spec = importlib.util.spec_from_file_location("photo_candidate", Path(__file__).parents[1] / "ml/train_photo_candidate.py")
candidate = importlib.util.module_from_spec(spec)
spec.loader.exec_module(candidate)


class ManifestSafety(unittest.TestCase):
    def check_invalid(self, change):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            rows = []
            for index, (split, label) in enumerate((s, c) for s in ("train", "val", "test") for c in ("a", "b")):
                name = f"{index}.png"
                Image.new("RGB", (8, 8), (index * 30, 0, 0)).save(root / name)
                rows.append(dict(path=name, label=label, split=split, source="source", license="CC BY 4.0", group=str(index)))
            change(rows)
            with (root / "manifest.csv").open("w", newline="") as handle:
                writer = csv.DictWriter(handle, fieldnames=rows[0].keys())
                writer.writeheader()
                writer.writerows(rows)
            with self.assertRaises(ValueError):
                candidate.load_rows(root / "manifest.csv")

    def test_group_leakage(self):
        self.check_invalid(lambda rows: rows[2].update(group=rows[0]["group"]))

    def test_pixel_leakage(self):
        self.check_invalid(lambda rows: rows[2].update(path=rows[0]["path"]))

    def test_path_escape(self):
        self.check_invalid(lambda rows: rows[0].update(path="../outside.png"))

    def test_missing_class_in_split(self):
        self.check_invalid(lambda rows: rows[-1].update(label="a"))


if __name__ == "__main__":
    unittest.main()
