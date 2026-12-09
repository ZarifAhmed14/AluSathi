"""Shared decision settings and optional, model-bound score calibration."""
import json
import math
from pathlib import Path

POLICY_PATH = Path(__file__).resolve().parents[1] / "src/lib/scan-policy.json"
POLICY = json.loads(POLICY_PATH.read_text(encoding="utf-8"))


def probabilities(logits, calibration=None, model_sha256=None):
    if len(logits) < 2 or not all(math.isfinite(x) for x in logits):
        raise ValueError("Invalid model scores")
    temperature = 1.0
    if calibration is not None:
        temperature = calibration["temperature"]
        evaluation = calibration["evaluation"]
        if (calibration["modelSha256"] != model_sha256 or not math.isfinite(temperature)
                or temperature <= 0 or evaluation["samples"] <= 0 or not math.isfinite(evaluation["nll"])):
            raise ValueError("Calibration does not match this model")
    maximum = max(logits)
    weights = [math.exp((x - maximum) / temperature) for x in logits]
    return [x / sum(weights) for x in weights]


def presence_decision(score):
    if not math.isfinite(score) or not 0 <= score <= 1:
        raise ValueError("Invalid presence score")
    settings = POLICY["presence"]
    return "accepted" if score >= settings["accept"] else "rejected" if score <= settings["reject"] else "uncertain"
