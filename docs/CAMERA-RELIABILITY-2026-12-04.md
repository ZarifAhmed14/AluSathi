# Camera reliability changes — 4 December 2026

Scope: requested findings 5, 7, 9, 10, 11 and 13. No disease-model weights were changed, and no field-validation approval was enabled. The user confirmed that expert-reviewed field photos are not available yet.

## 5. Harvested-potato capability

The uploaded-photo result and saved observation now describe possible visible surface marks. They do not assert that a potato is disease-free, identify a disease, or infer soft/wet tissue from a picture. The original internal model classes remain `healthy` and `defective` for compatibility; the displayed interpretation is narrower. Leaf disease and tuber screening remain separate.

The actual browser pipeline was measured on 84 public source-labelled test photographs: 32 with no source defect, 32 with a source defect, and 20 unrelated objects. It produced 60 surface decisions, matching source labels on 39. Nineteen apparently clear potatoes were flagged as defective; two source-defect potatoes were reported clear. Twenty-four inputs abstained or were rejected, including all 20 unrelated objects. Median processing time was 85 ms and the 95th percentile was 101 ms on this workstation; these are not phone latency guarantees and do not describe first-use downloads.

Results: `test-results/tuber-screening-benchmark.json`. These source labels have not been reviewed by an agricultural expert, and physical-specimen independence is unknown. This benchmark identifies weak performance; it does not validate the existing surface classifier. The wording correction and benchmark are complete. Reliable field screening still needs reviewed images and an improved candidate that passes evaluation.

## 7. Disease-model generalisation

Not resolved: there are no newly reviewed field labels with which to substantiate improved disease accuracy. The old regional benchmark remains historical, and the leaf disease classifier remains disabled for farmer diagnosis.

The training command now accepts a reviewed field manifest, enforces specimen/session separation through the shared validator and requires a separate candidate checkpoint. It cannot overwrite the shipped leaf checkpoint through this path. Candidate training and evaluation retain `field_validated: false`; neither flips the deployment safeguard.

When reviewed images are ready, use the existing PyTorch training environment:

```powershell
python ml/train.py --data <field-image-folder> --manifest <reviewed-manifest.csv> --output .local-data/leaf-field-candidate.pt
python ml/evaluate.py --data <field-image-folder> --field-manifest <reviewed-manifest.csv> --model .local-data/leaf-field-candidate.pt --output .local-data/leaf-field-evaluation.json
```

No candidate was trained in this run. The new Python path passed syntax checks and validator tests, not end-to-end training with real field data.

## 9. Representative validation data

The data gap remains. New validation code prevents unreviewed labels, repeated pixel content, specimen/session leakage, unsafe paths and derived views split away from their originals. Training records the CSV and image-set fingerprints; field evaluation checks those fingerprints and evaluates only the test rows. Reports break down raw accuracy, coverage and accepted-result accuracy by disease class, phone, location, lighting and background.

CSV columns:

```text
file,label,split,source,specimen_id,session_id,phone_id,location,lighting,background,reviewer,review_status,parent_file
```

Use relative image paths within the dataset folder, `train`/`val`/`test` splits, and `expert_reviewed` only after an actual review. `parent_file` is empty for an original. Every class needs examples in every split. Specimen and session IDs must be unique across the entire dataset. Recorded reviewer information does not independently verify a reviewer's identity or expertise. Do not invent missing collection metadata. Group metadata and exact-pixel checks cannot prove the absence of all near duplicates.

## 10. Capture and preprocessing

Added content/dimension validation, explicit EXIF orientation handling, and capture guidance for dark, washed-out and severely low-detail photos. These quality heuristics are guidance, not a calibrated focus detector. Added an optional centre-square crop with a visible preview, so users can remove background while checking that the potato remains visible. Originals on disk are untouched.

Default model preprocessing remains consistent with the existing training/export setup. There is no new automatic potato-localisation model, and the crop is never silently applied. Browser/Python normalized-pixel mean difference was 0.0509 in the existing preprocessing regression check.

## 11. Failure handling and diagnostics

Presence/condition operations have bounded waits. Optional variety inference times out separately and cannot indefinitely block a surface result. The interface distinguishes poor photos, unsupported dimensions/content, unavailable recognition/condition models, timeouts, uncertainty and failed saving. A successful assessment remains visible if storage fails. The first unconfirmed photo is retained for the leaf-question fallback; retry counting still requires selecting another photo.

Developer diagnostics are available through `readScanDiagnostics()` in `src/lib/photo-check.ts`. The bounded in-memory list records stage, model version, duration, score or quality metrics, and failure reason. It contains no photos, filenames, account identifiers or location. The timer stops waiting for a result; it does not forcibly terminate a browser WebAssembly operation already running.

## 13. Test coverage and phone limits

Added separate rear-camera (`capture="environment"`) and gallery controls. Browser/device software ultimately decides how that capture hint is handled.

Verified with Playwright: six scanner reliability regressions; dark/bright/low-detail inputs; malformed content and dimension limits; EXIF rotation; explicit cropping; timeout/diagnostic behaviour; actual-model close-ups and failed downloads; and 320px layout. Eight Python tests cover field-data separation, review metadata, safe paths, duplicates and group metric denominators.

The held-out presence regression still accepted 166/175 usable potato photos and 0/49 usable unrelated photos. Of 310 selected inputs, 86 failed dimension validation before inference. These are development-benchmark results, not independent field accuracy.

Physical Android checks remain outstanding: camera choice, focus, orientation on OEM camera apps, memory pressure, interrupted camera activities and installed-APK behaviour on unseen field photographs. Desktop mobile emulation and synthetic EXIF checks do not establish these. No physical phone was available during this work.

## Built artifacts and delivery

The production website bundle and signed Android 1.1.1 APK were built from application-source fingerprint `8ff907abaad6901df38b9ee9872da8102a8ce331e4a12e414efeccd8a1586d13`. APK: `D:/Android/builds/AluSathi-Android-1.1.1-release.apk`; SHA-256 `e7b432159a95f0422a2113c80d5a5dceb0626a55a52c9445c7f1a76e799af675`.

The APK passed signature, non-debuggable manifest, restricted sharing and bundled-source checks. The website production build passed interrupted-model-download recovery, offline recognition after a warmed cache/reload, saved-result persistence and the stored-injection regression test. Bangla camera/gallery/crop controls were visually reviewed at 390px, and automated layout checks covered 320px.

These changes and the new APK are local. The existing public website and GitHub release were not replaced in this task. Review locally at `http://127.0.0.1:4176/farmer#photos`. Items 7 and 9 still need reviewed field data; item 13 still needs physical-device acceptance. The weak surface-classifier benchmark in item 5 must remain visible in any readiness assessment.
