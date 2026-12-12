import copy
import unittest

from ml.calibrate_scores import fit, validate
from ml.scan_policy import POLICY, presence_decision, probabilities


class CalibrationTest(unittest.TestCase):
    def data(self):
        # Synthetic scores exercise the fitter, not agricultural performance.
        return {"modelSha256": "model-a", "classes": ["not_potato", "potato"],
                "trainingGroups": ["train-session"],
                "calibration": [{"id": "a", "group": "cal-a", "label": "potato", "logits": [0, 9]},
                                {"id": "b", "group": "cal-b", "label": "not_potato", "logits": [0, 8]}],
                "test": [{"id": "c", "group": "test-a", "label": "potato", "logits": [0, 7]},
                         {"id": "d", "group": "test-b", "label": "not_potato", "logits": [0, 6]}]}

    def test_threshold_boundaries(self):
        self.assertEqual(presence_decision(POLICY["presence"]["reject"]), "rejected")
        self.assertEqual(presence_decision(POLICY["presence"]["accept"]), "accepted")
        self.assertEqual(presence_decision(0.1), "uncertain")
        for score in [float("nan"), -1, 2]:
            with self.assertRaises(ValueError):
                presence_decision(score)

    def test_temperature_changes_confidence_not_class(self):
        fitted = fit(self.data(), "model-a", "presence")
        self.assertGreater(fitted["temperature"], 1)
        self.assertLess(fitted["evaluation"]["nll"], fitted["uncalibratedEvaluation"]["nll"])
        self.assertEqual(fitted["evaluation"]["accuracy"], fitted["uncalibratedEvaluation"]["accuracy"])
        self.assertFalse(fitted["fieldValidated"])
        self.assertLess(probabilities([0, 9], fitted, "model-a")[1], probabilities([0, 9])[1])

    def test_calibration_rejects_wrong_model(self):
        fitted = fit(self.data(), "model-a", "presence")
        with self.assertRaises(ValueError):
            probabilities([0, 9], fitted, "model-b")

    def test_test_scores_do_not_choose_temperature(self):
        data = self.data()
        before = fit(data, "model-a", "presence")
        data["test"][0]["logits"] = [50, -50]
        self.assertEqual(before["temperature"], fit(data, "model-a", "presence")["temperature"])

    def test_missing_labels_and_split_overlap_fail(self):
        for change in [lambda d: d["test"][0].update(group="train-session"),
                       lambda d: d["test"][0].update(group="cal-a"),
                       lambda d: d["test"][0].update(id="a"),
                       lambda d: d.update(trainingGroups=[]),
                       lambda d: d["test"].pop(),
                       lambda d: d["test"][0].update(logits=[float("nan"), 1])]:
            data = copy.deepcopy(self.data())
            change(data)
            with self.assertRaises(ValueError):
                validate(data, "model-a", "presence")


if __name__ == "__main__":
    unittest.main()
