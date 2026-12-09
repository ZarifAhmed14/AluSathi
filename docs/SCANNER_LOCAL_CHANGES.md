# Local scanner changes

Scope: audit items 1, 2, 3, 4, 6, 8 and 12, plus the requested potato/onion/apple detection improvement.

## Current behaviour

- Potato presence has three outcomes: accepted, rejected, uncertain. The browser now compares a CLIP image embedding against fixed text references for potatoes, onions, apples and other objects. The old binary gate supplies a second opinion only for weak comparisons. An uncertain photo is not called a non-potato.
- `src/lib/scan-policy.json` keeps the legacy gate thresholds (reject <= 0.001, accept >= 0.8), also used by Python inspection/training reports. Its separate object rules require cosine similarity >= 0.25, potato lead >= 0.01 for direct acceptance, or another-object lead >= 0.025 for direct rejection. Otherwise both models must agree, or the result stays uncertain. Python legacy-gate scores are not the combined browser decision. These margins are development rules, not calibrated probabilities.
- Accepted potato photos show their available surface result independently of variety. An uncertain or unavailable variety never erases detection. Additional angles can be checked, with the existing three-photo limit.
- Variety is attempted for each accepted photo. The closest Diamant/Asterix candidate is shown with the existing limited-scope warning. Weak or conflicting candidates are not saved as an established variety. No additional variety labels or model weights were invented.
- The Farmer photo page exposes the leaf section. It runs the existing PlantVillage ONNX weights locally, using that model's resize/crop/normalisation. Photos are not uploaded. Its separate existing image-quality checks and manual symptom report remain.
- Leaf results stay unknown with no confidence percentage or disease probabilities while independent field validation or calibration is pending. This is real inference, not a prepared result; it is still not a validated diagnosis.
- ONNX and runtime URLs include their build-time SHA-256. Model bytes are checked before inference. Updated builds use a new model cache, remove the legacy model-only cache, and cache the versioned runtime assets for offline use. Farmer records are not deleted.

## Calibration

No real calibration was fitted: representative labelled scores and trustworthy specimen/session grouping are not present in this checkout. Policy calibration values deliberately remain null. A fitted temperature cannot fix an incorrect class prediction or establish field accuracy.

The standard-library tool accepts a JSON object containing:

- `modelSha256`: hash of the exact model being calibrated.
- `classes`: output class order (presence: `not_potato`, `potato`; variety: `diamant`, `asterix`; leaf: `early_blight`, `healthy`, `late_blight`).
- `trainingGroups`: specimen/session groups used during model training.
- `calibration` and `test`: separate arrays of records with `id`, `group`, `label` and raw `logits`.

Every class must appear in both score sets. IDs and collection groups must not overlap; training groups cannot be reused. The tool cannot verify an agricultural label or unknown source relationships; expert review is still needed. It chooses temperature using calibration records only and reports final-test NLL, Brier score, calibration error and unchanged top-class accuracy. It never changes model weights, field-validation approval or the active policy automatically.

Run with your actual reviewed score file:

```powershell
python ml/calibrate_scores.py --scores <reviewed-score-file.json> --model public/models/potato_presence.onnx --task presence --output <new-policy-file.json>
```

Use `variety` or `leaf` for browser models. Use `leaf-server` with the exact `.pt` checkpoint for the optional Python backend: ONNX and PyTorch file hashes are different. Review the separate test results before replacing the active policy. Restart the local server after policy changes.

## Verification and limits

`python -m unittest tests.test_score_calibration` verifies the calibration mechanism using explicitly synthetic scores. It is not a real accuracy benchmark.

`node tests/scanner-approved-updates.cjs` exercises the approved UI/policy changes in Bangla/English at desktop/mobile sizes, real ONNX inference, the leaf UI and model-integrity rejection. Controlled outputs isolate weak-variety behaviour; actual replay includes previously rejected mixed potatoes, a potato pile, onion and apple regression fixtures.

The existing binary-defect task, disease training, agricultural datasets, existing classifier preprocessing, silent `allSettled` handling and physical camera controls were not redesigned. The new CLIP encoder has its own required preprocessing and public-photo validation set. Browser-model tests do not establish physical-phone/APK accuracy. No APK was rebuilt.

The optional Python API requires the repository's existing Python dependencies. They are not installed in this checkout; its changed source can be syntax checked, but API integration tests cannot run here without that environment. The local leaf preview uses actual browser inference and does not require that API.

## Object encoder and reproduction

The added encoder is [Xenova/clip-vit-base-patch32](https://huggingface.co/Xenova/clip-vit-base-patch32), converted from OpenAI CLIP, pinned at revision `6b7c523703ae26e39be4b03774966f8571c7f523`. The quantized vision encoder is 89,117,001 bytes (85.0 MiB). SHA-256: `583fd1110a514667812fee7d684952aaf82a99b959760c8d7dca7e0ab9839299`. Its source card is `public/models/potato_object_clip.json`; the upstream MIT notice is included as `CLIP-LICENSE.txt`.

Only the vision encoder is shipped. The fixed text embeddings in `src/lib/potato-object-anchors.json` were generated from descriptive prompts, not from these test photos. Raw red, white, yellow and dirty potatoes are included; no image hashes or filenames decide the prediction. Images remain on this device. No cloud image service or new application dependency was added. Missing, corrupt or mismatched model bytes cause an error, never an automatic potato result.

CLIP preprocessing uses RGB, short-side resize to 224, centre crop, division by 255, and CLIP mean/std. Browser canvas high-quality interpolation differs slightly from Pillow bicubic. Final validation therefore uses browser WASM inference and the actual scanner, not Python scores alone.

For text-reference reproduction, download the pinned repository's `onnx/text_model_quantized.onnx` as `text.onnx`, `onnx/vision_model_quantized.onnx` as `vision.onnx`, and `tokenizer.json` into an ignored development directory. `ml/build_object_anchors.py --assets <directory>` verifies all three hashes before generating references. Development tools: numpy 2.5.5, onnxruntime 1.32.0, tokenizers 0.23.3; an isolated `.ml-data/vision-env` was used. These are not application dependencies. Regenerating references requires a fresh scanner test; quantized embeddings can vary with runtime and batching.

The initial 14 development photos exposed the old failures. Twelve additional photos then exposed weaker red-potato and mixed-scene recognition. The prompt set was broadened before a final, separate eight-photo set was evaluated. The 14+12 photos are development/regression evidence; only the last eight were held out from these choices. Unknown overlap with CLIP pretraining prevents a claim of independent field accuracy. Source URLs, authors, licences, hashes and visual-review notes remain in the local validation manifests.

Run the complete local photo replay with:

```powershell
node tests/scanner-photo-validation.cjs test-results/scanner-validation-v2/all-manifest.json
node tests/scanner-approved-updates.cjs
node tests/scanner-offline-assets.cjs
```

The replay compares the old and new decisions, exercises each photo through the UI, checks saved-record counts, captures screenshots, checks narrow layouts and rejects image uploads. Full photo/report artifacts live under ignored `test-results/`; the three reusable regression images have attribution under `tests/fixtures/`.

The larger model requires an initial 85 MiB download before caching. Desktop timing does not establish low-end phone performance. Disease accuracy, variety accuracy, a physical camera and a rebuilt APK are outside this validation.

## Local retest result — 5 December 2026

Actual browser inference and UI replay: 34 visually reviewed public/repository photos, no model mocks in the photo validation run.

| Set | True subject | Old accepted / rejected / uncertain | New accepted / rejected / uncertain |
| --- | --- | --- | --- |
| Original 14 development photos | 7 potato | 4 / 1 / 2 | 7 / 0 / 0 |
| Original 14 development photos | 7 non-potato | 2 / 3 / 2 | 0 / 6 / 1 |
| Additional 12 development photos | 4 potato | 0 / 3 / 1 | 2 / 0 / 2 |
| Additional 12 development photos | 8 non-potato | 0 / 4 / 4 | 0 / 7 / 1 |
| Final 8 held-out photos | 4 potato | 0 / 3 / 1 | 3 / 0 / 1 |
| Final 8 held-out photos | 4 non-potato | 2 / 1 / 1 | 0 / 3 / 1 |

Combined: potatoes accepted improved from 4/15 to 12/15, with zero potato rejections and three uncertain. Non-potato false accepts decreased from 4/19 to 0/19; 16 were rejected and three uncertain. All eight onion/apple photos were rejected. These are convenience-sample counts, not a field accuracy estimate. Both older sets informed development; only the final eight were held out.

Remaining potato uncertainties: `Potato` (unusual selective-colour sprouted photo), `Red_potatoes` (red close-up confused with sweet potato), and `Potatoes-5785 - Hans Braxmeier` (potatoes behind orange sack mesh). Non-potato uncertainties: raw sweet potato, dried ginger and a cooked sweet-potato meal. These produce no saved success record. All 34 UI results matched the direct detector; rejected/uncertain photos saved zero records, accepted photos saved one. No browser page errors, photo uploads or horizontal overflow occurred. Four real-photo replays at 390×844 also matched the expected outcomes; screenshots were inspected.

Executed successfully:

- `npm run check`: TypeScript, ESLint (10 existing React refresh warnings, zero errors), production/PWA build. Build reports large chunks; the added text references increase the scanner chunk.
- `python -m unittest tests.test_score_calibration`: five tests passed.
- `python -m py_compile ml/build_object_anchors.py`: passed.
- `node tests/scanner-approved-updates.cjs`: Bangla/English desktop/mobile checks, actual positive/negative regression inference, unchanged leaf validation block, no image upload, corrupt legacy and new model bytes rejected.
- `node tests/scanner-offline-assets.cjs`: production model/runtime caches warmed, legacy cache removed, actual potato detection succeeded after offline reload.
- `node tests/scanner-photo-validation.cjs test-results/scanner-validation-v2/all-manifest.json`: all 34 photos, baseline comparison, UI, persistence, screenshots, no false accepts; passed.
- `git diff --check`: passed.

Security checks: the new encoder is pinned and hash-checked, its text references are bound to that hash, photos never leave the browser, and no remote scripts, upload endpoint, secret or HTML rendering path was added. The local API on port 8765 is not running: preview logs show an existing `/auth/session` connection refusal. Scanner tests use the existing demo entry and actual local inference; they do not establish authenticated/API operation. Physical-camera capture, APK, leaf/disease field accuracy, variety accuracy and slow-phone timing remain untested. The older `tests/variety-scanner.cjs` suite expects removed scanner controls/wording and was not claimed as passed. These results were collected locally before publication.
