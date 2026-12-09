import csv
import tempfile
import unittest
from pathlib import Path
from PIL import Image
from ml.field_dataset import FIELDS, load_field_manifest, grouped_field_metrics


class FieldDatasetTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.classes = ["early_blight", "healthy", "late_blight"]
        self.rows = []
        for index, (split, label) in enumerate((s, c) for s in ("train", "val", "test") for c in self.classes):
            name = str(index) + ".png"
            Image.new("RGB", (128, 128), (index * 20, 80, 90)).save(self.root / name)
            self.rows.append(dict(zip(FIELDS, (name, label, split, "fixture", "plant-"+str(index), "session-"+split,
                                              "phone-1", "test-site", "daylight", "field", "fixture-reviewer", "expert_reviewed", ""))))

    def load(self):
        path = self.root / "manifest.csv"
        with path.open("w", newline="", encoding="utf-8") as handle:
            writer = csv.DictWriter(handle, fieldnames=FIELDS)
            writer.writeheader(); writer.writerows(self.rows)
        return load_field_manifest(self.root, path, self.classes)

    def test_valid_groups_and_slice_counts(self):
        train, val, test, _, audit = self.load()
        self.assertEqual([len(train), len(val), len(test)], [3, 3, 3])
        self.assertEqual(audit["slice_counts"]["test/phone_id"], {"phone-1": 3})
        self.assertFalse(audit["field_validated"])

    def test_unreviewed_labels_rejected(self):
        self.rows[0]["review_status"] = "unreviewed"
        with self.assertRaisesRegex(ValueError, "Unreviewed"): self.load()

    def test_session_leakage_rejected(self):
        self.rows[3]["session_id"] = self.rows[0]["session_id"]
        with self.assertRaisesRegex(ValueError, "session_id"): self.load()

    def test_specimen_leakage_across_sources_rejected(self):
        self.rows[3]["specimen_id"] = self.rows[0]["specimen_id"]
        self.rows[3]["source"] = "another-source"
        with self.assertRaisesRegex(ValueError, "specimen_id"): self.load()

    def test_pixel_duplicates_rejected(self):
        (self.root / "3.png").write_bytes((self.root / "0.png").read_bytes())
        with self.assertRaisesRegex(ValueError, "Duplicate image pixels"): self.load()

    def test_derived_view_cannot_cross_split(self):
        self.rows[3]["parent_file"] = "0.png"
        with self.assertRaisesRegex(ValueError, "Derived views"): self.load()

    def test_path_traversal_rejected(self):
        self.rows[0]["file"] = "../outside.png"
        with self.assertRaisesRegex(ValueError, "inside the dataset root"): self.load()

    def test_group_metrics_keep_abstentions_in_denominator(self):
        rows = [{"actual": "healthy", "phone_id": "phone-1", "location": "test-site", "lighting": "daylight",
                 "background": "field", "correct": correct, "rejected": rejected}
                for correct, rejected in [(True, False), (False, False), (True, True)]]
        result = grouped_field_metrics(rows)["phone_id"]["phone-1"]
        self.assertEqual(result["accuracy"], 2/3)
        self.assertEqual(result["coverage"], 2/3)
        self.assertEqual(result["accepted_accuracy"], .5)


if __name__ == "__main__": unittest.main()
