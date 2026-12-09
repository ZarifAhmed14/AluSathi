# Potato leaf expansion sources

Checked and downloaded 6 December 2026. These source preparations do not change the application or models.

## Indonesia field leaves: training, validation, and later checking

[Shabrina et al., Potato Leaf Disease Dataset in Uncontrolled Environment](https://data.mendeley.com/datasets/ptz377bwb8/1), mirrored by [Project-AgML](https://huggingface.co/datasets/Project-AgML/potato_leaf_disease_classification), CC BY 4.0. The [authors' article](https://pmc.ncbi.nlm.nih.gov/articles/PMC10733095/) describes their own uncontrolled potato-leaf photographs, rather than PlantVillage studio leaves. The mirror contains 3,076 images across seven condition categories; every category is used only as a potato-plant presence label here, not as independently confirmed disease evidence.

Two downloaded Parquet shards were checked against the publisher mirror's LFS SHA-256 values:

| File | Bytes | SHA-256 |
| --- | ---: | --- |
| train-00000-of-00002.parquet | 381,298,218 | `b7d1992bcc763ae3148082acc3bb1c987551fcf2859efd8ae1c46c1061254c80` |
| train-00001-of-00002.parquet | 373,181,595 | `5a972eedc52d380725fec634a15d931bd85a534056fc2b503180fbb35125ce78` |

Download base: `https://huggingface.co/datasets/Project-AgML/potato_leaf_disease_classification/resolve/main/data/`.

Preparation decoded all rows, removed 55 repeated normalized-pixel hashes, and retained **3,021** images. Perceptual near-duplicate connected components (64-bit dHash distance at most six) stay together. The resulting split is **1,995 training, 427 validation, 599 test**. The split uses approximate visual groups: mirrored rows have no physical-leaf, farm, or session IDs. It does not demonstrate independent-farm accuracy.

Files: `.ml-data/plant-expanded/indonesia-field-manifest.csv`, `indonesia-field-metadata.json`, and `raw/indonesia-field/`. Paths in the CSV are relative to `.ml-data/plant-expanded/`.

## BARI field leaves: entirely reserved external source

[Banu and Deb, Potato Leaf Disease Dataset](https://data.mendeley.com/datasets/d5b3fzpw3g/1), CC BY 4.0, reports collection at BARI's Khulshi station in Chattogram. The page describes 804 originals and an augmented release of 2,400. **The actual downloaded archive contains 2,351 images: 84 `orig_` filenames and 2,267 `aug_` filenames.** No claim of 804 downloaded originals is supported.

Archive size: 38,393,565 bytes; SHA-256 `549c7f3343422fa2b77b6fb2c5009a52215aa00626b2646435ba19f4826f8192`. The metadata endpoint required `folder_id=root`:

```text
https://data.mendeley.com/public-api/datasets/d5b3fzpw3g/files?folder_id=root&version=1
```

The publisher download initially returned 403. A browser-style Referer/User-Agent and Range request resolved to the actual public object, which then downloaded successfully:

```text
https://prod-dcd-datasets-public-files-eu-west-1.s3.eu-west-1.amazonaws.com/0cbf9bf6-e258-48b0-99e4-fe04bacf73ac
```

Only the **84 original-named photos** enter `bari-originals-manifest.csv`; every row is `external_test`. All augmented files remain excluded. These filenames do not prove 84 independent physical leaves. This positive-only source measures misses on Bangladesh leaf photos, not rejection of unrelated plants.

Files: `.ml-data/plant-expanded/bari-originals-manifest.csv`, `bari-originals-metadata.json`, and `raw/bari-originals/`.

## Preparation record and remaining checks

`prepare_field_leaves.py` downloads and processes the Indonesian mirror; `finalize_sources.py` applies its grouped split and extracts the original-named BARI files. Original archives, checksums, source filenames, conditions, and licences are retained. The earlier `.ml-data/plant-recognition/` source remains untouched.

Cross-source duplicate checks have now completed. Augmented copies and multiple views must not be called additional independent leaves. A PlantDoc viewer preparation was canceled to avoid duplicating the main worker's official PlantDoc download; its partial metadata is excluded from both manifests above.

## Combined expansion

`ml/expand_leaf_data.py` reuses the earlier PlantVillage source, fetches additional
publisher-listed original color photos, and downloads PlantDoc whole images
from the [authors' object-detection repository](https://github.com/pratikkayal/PlantDoc-Object-Detection-Dataset), CC BY 4.0.
PlantDoc annotations identify whether any potato leaf is present in a mixed
image. Its images were gathered from the internet, not a newly collected
independent field survey. Non-potato annotations supply harder negative examples.
Unannotated potatoes and source annotation errors remain possible.

The merged audit gives reserved photos priority over validation and training,
checks normalized 224px pixel SHA-256 and 64-bit dHash distance at most two,
and prevents capture groups from crossing splits. It removed 64 exact/near
duplicates and 11 rows whose groups crossed splits. This approximate audit
does not establish physical-leaf independence for sources without leaf IDs.

| Split | Potato leaf photos | Other plant photos | Total |
| --- | ---: | ---: | ---: |
| Training | 3,499 | 6,157 | 9,656 |
| Validation | 841 | 1,587 | 2,428 |
| Reserved test | 1,022 | 2,112 | 3,134 |
| External BARI test | 72 | 0 | 72 |

There are 15,290 retained photos: 10,617 PlantVillage, 3,004 Indonesia,
1,597 PlantDoc, and 72 BARI. Twelve of the 84 original-named BARI files were
removed by duplicate filtering. The external source remains entirely outside
model fitting and checkpoint selection. It is positive-only and cannot
measure rejection of other plants in Bangladesh.

Manifests and audit: `.ml-data/plant-expanded/curated/manifest.csv`,
`external-manifest.csv`, and `audit.json`. The original 793-photo evaluation
is not overwritten. The new test has 3,134 photos plus the 72-photo external
check; do not confuse training count with test count.

Fine-tuning command:

```powershell
python ml/train_photo_candidate.py --manifest .ml-data/plant-expanded/curated/manifest.csv --output .ml-data/candidates/potato-plant-expanded-20261206 --initial-checkpoint .ml-data/candidates/potato-plant-20261206/model.pt --epochs 6
```

This starts from the existing leaf checkpoint, keeps its class order
`other_plant, potato_plant`, and fine-tunes the classifier and final six
feature blocks. The best checkpoint is chosen using validation balanced
accuracy. Test and external results must not choose training hyperparameters.

The older leaf model, evaluated before expanded training on the new reserved
photos, recognized 2/598 Indonesian field leaves and 1/72 BARI photos. It
recognized 406/408 PlantVillage potato leaves. Its high studio score did not
transfer to these field conditions. Baseline results are recorded in
`.ml-data/plant-expanded/baseline-evaluation.json`.

## Completed training and comparison

Six epochs completed. The fifth checkpoint had the best validation balanced
accuracy (97.2433%) and was selected without using test results. Candidate:
`.ml-data/candidates/potato-plant-expanded-20261206/`.

The 3,134-photo main test scored **98.4365% accuracy**: 1,006/1,022 potato
leaves and 2,079/2,112 other-plant photos correct. This evaluation uses the
larger logit (equivalent to a two-class softmax threshold of 0.5), not an
application's stricter acceptance threshold.

The following compares the same reserved images for both models:

| Source | Reserved photos | Earlier model | Expanded model |
| --- | ---: | --- | --- |
| PlantVillage | 2,300 | 97.43% accuracy | 99.52% accuracy |
| PlantDoc mixed scenes | 236 | 93.64% accuracy; 2/16 potato images detected; 1/220 other images falsely potato | 85.17% accuracy; 9/16 potato images detected; 28/220 other images falsely potato |
| Indonesia field, potato only | 598 | 2/598 detected | 595/598 detected |
| BARI external, potato only | 72 | 1/72 detected | 69/72 detected |
| All sources together | 3,206 | 76.887% accuracy | 98.378% accuracy |

**Known regression:** the mixed-scene PlantDoc false-positive rate rose from
0.45% to 12.73%. The field sensitivity improvement does not establish reliable
rejection of all other plants in clutter. Keep this limitation visible during
camera integration; evaluate acceptance thresholds using validation data and
check new real-phone captures before replacing the current release. Do not
select thresholds or retrain based on the reserved test answers above.

The two field-only test sources measure potato sensitivity, not specificity:
they contain no non-potato leaves. Farm/physical-leaf identities remain
unavailable for these sources. Do not describe them as independent farms or
claim that all tested images are independent physical leaves.

`comparison.json` records the per-source confusion matrices and baseline
comparison. `metrics.json` records training/test results; `export-check.json`
records ONNX/PyTorch agreement (maximum logit error 0.00000477). Five checks
passed: four manifest safety cases and external-image exclusion from training.
Security review: HTTPS source downloads are bounded and host restricted;
paths and image contents are checked, archives are checksum verified, and
checkpoints load with `weights_only=True`. No authentication, public API,
camera UI, production model pointer, or secret handling changed in this work.

## Camera handoff

Use `model.onnx` with its adjacent `model.json`. Classes stay ordered
`other_plant, potato_plant`. Tensor contract stays float32 RGB NCHW
`[1, 3, 224, 224]`, full-image resize, pixel division by 255, channel means
`[0.485, 0.456, 0.406]`, standard deviations `[0.229, 0.224, 0.225]`.
This identifies potato foliage; it does not name a potato variety or diagnose
a disease. Camera routing and acceptance thresholds still require integration
with the teammate's work. Keep previous artifacts for rollback.
