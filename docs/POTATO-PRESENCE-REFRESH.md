# Potato presence refresh — 30 November 2026

This run improves the browser's potato-presence gate. It retains the deployed
MobileNetV3 feature extractor and fits a new binary classifier on its features.
It does not retrain the separate visible-condition or two-variety models.
The original broad-object classifier is retained as a negative veto at its
previously documented 0.001 rejection threshold. Both heads run in the same
ONNX session. This prevents forgetting strong rejection cases such as the
existing unrelated-orange fixture.

## Photographs

19,673 candidate images were downloaded. Metadata inspection identified 3,465
explicitly augmented PotatoCare images, which are excluded from fitting and
evaluation. Pixel SHA-256 and 64-bit difference hashes then remove duplicate
or near-duplicate views, including neighbours of the existing browser fixtures.
7,549 such duplicates are removed, leaving 8,659 retained images. Lighting and
small-object variations are derived only from training originals; these views
are not counted as additional photographs.

| Split | Photographs | Purpose |
| --- | ---: | --- |
| Training | 2,128 | Fit the classifier and feature scaling |
| Validation | 942 | Choose regularization and operating threshold |
| Test | 5,589 | Compare the final candidate against the original model |

Final counts and results are recorded in `ml/artifacts/potato_presence_refresh.metrics.json`.

The 2,128 training originals produce 4,256 additional training-only views for
lighting and small-object robustness. Validation and test images receive no
training augmentation.

## Measured result

At the website's unchanged 0.95 acceptance score, the original model accepted
1,979/5,455 test potatoes (36.3%). The replacement accepts 5,203/5,455 (95.4%)
and rejects all 134 tested non-potato images, versus 77/134 for the original.
These scores apply to this development benchmark, not all camera photographs.

For the phone-photo source specifically, the replacement accepts 28/30 potato
photos and rejects 49/49 other vegetables. It still misses two potato photos.
The mobile browser check accepted 17/18 selected test potatoes and rejected
6/6 selected vegetables. Actual upload tests also checked the two existing
close-ups and the unrelated-orange fixture. Exported ONNX numerical parity
was checked on 20 test images.

Verification passed: TypeScript, ESLint (zero errors; ten existing Fast Refresh
warnings), production/PWA build, browser inference/upload checks, controlled
retry and malformed-image checks, missing-condition-model recovery, download
host rejection, and matching source/build ONNX SHA-256 hashes. Final split IDs
and pixel/perceptual hashes are recorded in
`ml/artifacts/potato_presence_refresh.split.csv` for auditing.

The refreshed model is installed in the local checkout and production build.
It was deployed to the live website on 1 December 2026; its live bytes were
verified against the local model. It has not been packaged into a new native app.
The expanded browser check is recorded in
[network and recognition verification](NETWORK-AND-RECOGNITION-2026-12-01.md).

Sources include healthy and visibly damaged tubers from PotatoCare, Bogura
multi-view tubers, BanglaVeg mobile photos, and selected Fruits-360 potatoes,
sweet potatoes, ginger, onions, carrots, beetroot, apples, bananas and oranges.
See [source research](POTATO-DATA-SOURCES.md) and the distributed
`public/models/potato_presence.ATTRIBUTION.txt` for credits and licences.

Later-session Bogura photos and one entire ginger category are held out. Exact
and perceptual neighbours are removed across all splits. However, physical
tuber identifiers are missing, and rotation sequences can remain correlated.
These counts describe photographs, not independent tubers or farms. Test data
is heavily weighted toward potatoes; report potato recall and non-potato
rejection separately, rather than one flattering overall accuracy figure.

Earlier held-out photos were used as a development benchmark to identify weak
natural-background recognition. Their split was locked before adding more
phone photos. New photos were split before fitting. This is a development
benchmark, not an untouched independent farm trial.

## Reproduce

Use the repository root as the working directory. Install
`ml/requirements-presence-refresh.txt` in a Python environment. Keep all raw
data under ignored `.ml-data` on D:.

1. Download the PotatoCare Parquet file listed in the source research. Its
   SHA-256 must match the preparation script.
2. Clone the pinned Fruits-360 revision listed in the model attribution and
   sparse-checkout the categories named above under `.ml-data/fruits360`.
3. Obtain the complete Bogura archive under `.ml-data/variety/bogura.zip`;
   its published SHA-256 is checked before use.
4. Run `python ml/prepare_presence_refresh.py`. This decodes tuber photos,
   excludes ambiguous stem/miscellaneous categories, and downloads a bounded
   sample of natural-background vegetables with retry/backoff handling.
5. Run `python ml/refresh_potato_presence.py`. It preserves the original ONNX,
   records source identities and splits, removes duplicate views, caches frozen
   features, fits the classifier and checks exported ONNX numerical parity.
6. Inspect `.ml-data/presence-refresh/report.json`, then run
   `node tests/presence-refresh.cjs` against the local Vite website. Browser
   tests load the candidate without replacing the current public model.

The candidate is kept separate until measured comparisons and browser checks
pass. A versioned model request is required when publishing to avoid reusing
the previous CacheFirst service-worker entry.

## Practical limits

The gate checks whether the photograph resembles a potato. It does not identify
a pathogen, certify food safety, count tubers, or establish a commercial grade.
Online-image results cannot guarantee recognition of every phone photograph.
New field photos should be held out by physical tuber and collection session
before using them as independent evaluation evidence.
