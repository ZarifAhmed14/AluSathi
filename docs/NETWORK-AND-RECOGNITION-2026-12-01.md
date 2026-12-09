# Bad internet, recognition and live consistency

Checked 1 December 2026. This pass expanded verification; it did not retrain models,
change recognition thresholds or implement the proposed usability layouts.

## Bad internet recovery

Passed against `https://alusathi-fieldwatch.vercel.app` in isolated Chromium profiles:

- `tests/weak-network.cjs`: disconnect after filling an expense but before Save,
  offline expense/task saving, offline reload, full browser restart, role re-entry,
  reconnection and identical retained records without duplication.
- `tests/recognition-network.cjs`: deliberately reset the first presence-model
  download. The screen offered retry, the check button remained usable, and no
  result was saved. Retrying the same selected photo succeeded.
- After downloading the actual recognition models online, disconnected, reloaded
  the photo page and checked a potato offline. It completed on-device; the saved
  result survived reconnect and reload.

First-ever use needs internet to download the website and models. Clearing site
data or browser cache eviction can require downloading them again. These are
controlled disconnect/interruption checks, not measurements of a particular mobile
carrier. Native app background behavior and real account cloud sync were not tested.

## Recognition accuracy

`tests/presence-refresh.cjs` now tests the current public model by default, instead
of silently substituting the candidate model. A separate candidate must be supplied
explicitly with `CANDIDATE_MODEL`. The operating threshold remains 0.95.

Selected 310 images deterministically from existing test-split groups, spread across
their sorted identifiers, with at most 120 per source/label group. The application
rejected 86 inputs on image dimensions: 85 small Fruits-360 images and one PotatoCare
image. Those are reported separately and are not counted as correct model rejections.

| Valid-image source | Potatoes accepted / tested | Non-potatoes accepted / tested |
| --- | ---: | ---: |
| Bogura | 114 / 120 | No negatives in this group |
| PotatoCare | 24 / 25 | No negatives in this group |
| BanglaVeg phone photos | 28 / 30 | 0 / 49 |
| Total | 166 / 175 (94.9%) | 0 / 49 |

Nine valid potato photos were missed. Their dataset categories were two healthy
Lal Pakri, four scab-labelled Rumana, one healthy PotatoCare and two BanglaVeg potato
photos. These are dataset labels, not new diagnoses. Exact image identifiers and
scores are in `test-results/presence-refresh-browser.json`.

The real upload path also accepted both existing potato close-ups and withheld
potato analysis from the orange fixture. `tests/potato-detection.cjs` passed controlled
uncertainty/retry handling, malformed JPEG and SVG rejection, and a missing-condition-
model error that permits retry without saving a result.

These photos come from the existing development benchmark. They are not a fresh,
independent farm trial, and multiple photos can represent the same physical potato.
Do not treat 94.9% as universal field accuracy or 0/49 false accepts as a guarantee.
No training or threshold tuning used these new test results. The separate surface-
condition and two-variety classifiers were not evaluated for accuracy in this pass.
This test measures potato recognition, not disease diagnosis or food safety.

## Live website consistency

Expanded `tests/site-consistency.cjs` to include all three recognition models,
variety metadata and the ONNX WebAssembly runtime. All 16 selected files returned
200 and matched the local production build byte-for-byte. All eight checked routes
and their entry scripts passed, including `/signup`.

Live deployment remains `dpl_57Ert2uEPyXU4PdENqB35ZpFZdse`. No new deployment was
needed: this pass changed tests and documentation only. Historical refresh notes
were corrected to reflect the model's actual deployment status. The experiment's
original metrics JSON remains a historical training-run artifact.

## Validation and security

Browser tests used synthetic local records and licensed source-image fixtures.
No real user records, credentials or account data were accessed or uploaded. No
authentication, upload validation, service-worker caching or model trust boundary
was weakened. Failed checks still save no health result. Model files are fetched
from the same origin and their deployed hashes match the local release.

JavaScript syntax checks and relevant diff whitespace checks passed. No production
code changed, so the prior production build remains the tested release.
