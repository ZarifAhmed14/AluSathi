# Potato plant and variety training sources

Checked 6 December 2026. Research and data preparation only; this note does not establish camera accuracy.

## Potato leaf recognition

- [Banu and Deb, Potato Leaf Disease Dataset](https://data.mendeley.com/datasets/d5b3fzpw3g/1), DOI 10.17632/d5b3fzpw3g.1: CC BY 4.0. Publisher reports 804 originals captured at BARI's Chattogram station and an augmented release of 2,400 images across six classes. The 36.6 MB ZIP should not be treated as 2,400 independent leaves. All classes can provide potato-plant positives, but cannot supply non-potato negatives. File and folder API requests returned HTTP 502 during this check, so no archive was downloaded.
- [Official PlantVillage repository](https://github.com/spMohanty/PlantVillage-Dataset) links its author's [Hugging Face release](https://huggingface.co/datasets/mohanty/PlantVillage). The author's card states CC BY-SA 3.0 and provides original color images, crop labels, physical-leaf grouping metadata, and publisher train/test lists. Potato positives come from healthy, early-blight, and late-blight folders; other crop leaves provide negatives. Its studio backgrounds differ from whole plants photographed outdoors.

Direct PlantVillage resources:

```text
https://huggingface.co/datasets/mohanty/PlantVillage/resolve/main/data.zip
https://huggingface.co/datasets/mohanty/PlantVillage/resolve/main/leaf_grouping/leaf-map.json
https://huggingface.co/datasets/mohanty/PlantVillage/resolve/main/splits/color_train.txt
https://huggingface.co/datasets/mohanty/PlantVillage/resolve/main/splits/color_test.txt
https://raw.githubusercontent.com/spMohanty/PlantVillage-Dataset/master/raw/color/<class>/<filename>
```

The full archive is 2,184,723,441 bytes; publisher HF LFS SHA-256 is `fba30c6a7965e49be94b47a62f8aff6cfb1c35c27f475f22092b56db41745e84`. Selected raw files avoid that download. GitHub's anonymous tree API was rate-limited, so the preparation uses the author's split lists instead. HF's viewer returned HTTP 501; its small converted Parquet files were not assumed to contain valid embedded images.

Local preparation: `.ml-data/plant-recognition/prepare_plantvillage.py`. It selects up to 2,000 potato and 2,000 other-crop leaves. It preserves publisher test membership, assigns validation by leaf-group hash within publisher training, excludes absent/ambiguous group mappings, decodes images, and emits `manifest.csv` with paths, labels, splits, sources, licences, and groups. Actual counts belong in its generated `source_metadata.json`; requested targets are not downloaded counts. Derivatives retain CC BY-SA 3.0 attribution obligations. No field-performance claim follows from this source.

## Four-variety target

Completed local download: 3,967 decoded photos. Training: 1,257 potato leaves and 1,283 other leaves. Validation: 343 potato and 291 other leaves. Test: 400 potato and 393 other leaves. The preparation assertion found no mapped leaf group shared across splits. This does not substitute for pixel-level near-duplicate auditing or a separate field test.

The [Bogura publisher release](https://data.mendeley.com/datasets/rgn2d2jb7f/1) is CC BY 4.0 and contains Diamant, Asterix, Lal Pakri, and Rumana. Its multi-view photos reuse tubers, have visual labels, and contain no Hagrai. Thus Lal Pakri is a possible immediate third class, but an unmatched image is not evidence of Hagrai.

The [2025 selected-area farmer survey](https://www.banglajol.info/index.php/SJA/article/view/76784/54554) reports Diamant 32.6%, Asterix 32.4%, Cardinal 8.7%, Courage 6.0%, and Pakhri 5.4% among its respondents. That supports Cardinal as third in that survey, not a national current popularity ranking. Cardinal training photos were not found in the verified local archive. Choosing Lal Pakri prioritizes available labeled data over claiming the three nationally most popular varieties.

Future Hagrai photos need grower/seed-source confirmation and physical-tuber IDs. Keep all views of the same tuber in one split; collect additional varieties as explicit unknown examples. A potato-leaf presence result must bypass tuber-variety inference.
