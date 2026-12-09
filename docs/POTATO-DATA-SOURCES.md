# Public potato-photo sources

Checked 30 November 2026. These are publisher counts, not counts of images downloaded or used for a new training run. Recount decoded, deduplicated images before reporting a final training count.

## Immediately accessible sources

1. [PotatoCare through Project-AgML](https://huggingface.co/datasets/Project-AgML/potato_disease_classification): 3,905 rows, including 815 healthy potatoes and visibly damaged/rotten tubers across ten classes. The [dataset card](https://huggingface.co/datasets/Project-AgML/potato_disease_classification/raw/main/README.md) states CC BY 4.0 and explicitly identifies its source as [Islam and Afrin's PotatoCare V2](https://data.mendeley.com/datasets/7vm7xskfg4/2). This is a reformatted mirror, not a new independent source. The original page's headline 10,117 does not agree with its listed class counts; use the actual decoded count, not that headline. Avoid treating the card's generic field-environment wording as verified capture provenance: the original says the images were compiled from multiple sources.
2. [BanglaVeg original publication](https://data.mendeley.com/datasets/b9rvg4f2st/4), Md Jobayer Ahmed, Ratu Saha, Arpon Kishore Dutta and Mayen Uddin Mojumdar: 4,319 raw mobile-phone images in natural backgrounds, including 365 potato and 3,954 other-vegetable images, CC BY 4.0. [Project-AgML mirror](https://huggingface.co/datasets/Project-AgML/vegetable_classification_bangladesh) preserves these counts and cites the original DOI. Its five Parquet files total about 2.3 GB; the public dataset-viewer rows API permits selected original-image downloads instead of fetching every shard.

Verified accessible PotatoCare binary: https://huggingface.co/datasets/Project-AgML/potato_disease_classification/resolve/main/data/train-00000-of-00001.parquet

- Size 93,064,969 bytes, SHA-256 `ba3c1f0bf697d8c4fb5d374ac358465af5a79d7719eff898939f90e0c50eb737` from the Hugging Face LFS metadata.
- A range GET returned HTTP 206 and the expected `PAR1` Parquet magic bytes.
- BanglaVeg selected-row endpoint (up to 100 rows per page): https://datasets-server.huggingface.co/rows?dataset=Project-AgML/vegetable_classification_bangladesh&config=default&split=train&offset=1800&length=100 . Rows include `row_idx`, integer `label`, signed `image.src`, and image dimensions. Preserve dataset revision and row identifiers; do not commit expiring signed URLs as durable provenance.
- Together these supply 8,224 source photographs before deduplication and splitting. This is a candidate pool, not a promised number trained. Hold out grouped near-duplicates and collection sources where possible.

## Strong additional source: Dhaka market tubers

[Diamant Potato Dataset for ROI and Surface Defect Instance Segmentation](https://data.mendeley.com/datasets/4vty9rz7zw/1), Meherose Hossain Tasnia, DOI 10.17632/4vty9rz7zw.1, CC BY 4.0.

- ROI: 2,386 photographs, including 1,938 single-potato, 304 group, 74 pure distractor, and 70 mixed-distractor images. Pure distractors have empty annotation files; mixed distractors still contain potatoes and must be positive for image-level presence training.
- Publisher split: 1,670 training, 477 validation, 239 test. Photos came from Ashulia, Banasree and Khilgaon markets. Each tuber can appear in multiple orientations, and the publisher split is image-level. Do not call these independent-tuber or independent-site evaluation results.
- A separate 1,724-image defect set contains preprocessed, background-removed, green-boosted PNGs. This is a poor direct replacement for a whole-phone-photo classifier unless its preprocessing and task differences are handled.

Verified file metadata from the publisher API:

| Archive | Bytes | SHA-256 |
| --- | ---: | --- |
| roi_dataset.zip | 5,023,903,032 | `27a32167f8c71b88c8ec88f80249b91a3a019ecc1992ed6e95f67fac262cea0d` |
| defect_dataset.zip | 3,918,095,437 | `89cbdfc1072415e35ec11fc4a22318a848fa90285b1a927112438af1c1bc3d48` |

ROI download: https://data.mendeley.com/public-files/datasets/4vty9rz7zw/files/187b5ef3-d642-4cbd-9cef-3dcab2d84ddd/file_downloaded

Metadata: https://data.mendeley.com/public-api/datasets/4vty9rz7zw/files?folder_id=1d52c81c-860d-454e-8349-36c8055a7bff&version=1

The file API intermittently returned HTTP 502 during this check. Folder discovery is `/public-api/datasets/4vty9rz7zw/folders/1`; a root-only file query misses the nested archives. Range-selecting members of the 5 GB archive can avoid downloading the entire original-resolution collection, provided individual member CRCs are checked and provenance is retained.

Actual binary access was unstable: some requests returned HTTP 502 or a 200 JSON error instead of ZIP bytes; guessed S3 paths returned 403. Metadata availability does not establish download completion. Prefer the verified Hugging Face routes above for the immediate run if this persists.

## Existing source: Bogura tubers

[Multi-view RGB image dataset of four potato varieties](https://data.mendeley.com/datasets/rgn2d2jb7f/1), Samiul Islam Saif, Mst. Fahmida Tasnim Saba and M Shamim Kaiser, CC BY 4.0.

Publisher count: 9,106 JPGs, four varieties, 18 variety/condition folders. Collected at New Kafela Cold Storage, Shibganj, Bogura, with smartphones. Same physical tubers have five orientations and two backgrounds. Condition labels are visual assessments, not laboratory-confirmed pathogen diagnoses.

This source already appears in `ml/POTATO_GATE.md` and the existing gate trainer. Reusing it is useful, but it is not newly discovered independent validation data.

## Additional negatives and potato positives

| Source | Publisher count and content | Licence and suitability |
| --- | --- | --- |
| [A Dataset for Vegetable Identification](https://data.mendeley.com/datasets/dc5r4jhbd3/1) | 4,800 total: 800 each of potato, onion, eggplant, beans, ladies finger and pointed gourd | CC BY 4.0. Authors: Junayed Ahamed, Sushanto kumar roy, Mayen Uddin Mojumdar. Useful 800 positives + 4,000 vegetable negatives if files are verified accessible. |
| [Vegetable Recognition Dataset](https://data.mendeley.com/datasets/chv7dmvtfm/1) | Publisher says over 8,000 images across potato, tomato, ginger, garlic, chili, brinjal, carrot, onion; exact per-class count not supplied | CC BY 4.0. Authors: AKSHAT karwal, Avantika Som, Aryan Singh Patel, Divesh Sisodia. Self-photographed in varied settings; ginger/onion are valuable hard negatives. Count downloaded files before allocating splits. |
| [Fruits-360 official repository](https://github.com/fruits-360/fruits-360-100x100) | 200,201 total images across 278 classes in current README; includes potato, sweet potato, ginger and onion | [CC BY-SA 4.0](https://github.com/fruits-360/fruits-360-100x100/blob/main/LICENSE). 100-pixel studio images and correlated rotation sequences; less suitable as sole training or field-performance evidence. Preserve original split and attribution. |

## Recommended use

Fine-tune the existing presence model with Dhaka ROI training photos plus varied non-potato photographs. Keep publisher validation/test photos out of fitting; group repeated tuber views where identifiers permit. Evaluate whole images, including multi-potato scenes, rather than only cropped tubers. Add external phone photos and confusing objects for a source-separated check. Report positive false rejections, negative false accepts, and uncertain outcomes separately; a larger training count alone does not establish event reliability.

Avoid counting augmented copies as new independent photographs. Do not train the gate with leaf images mislabeled as potato tubers. Do not silently convert visible-defect labels into disease-treatment claims.
