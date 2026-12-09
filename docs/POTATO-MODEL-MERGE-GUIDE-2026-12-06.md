# Potato camera model handoff

## Requested four varieties

Target: Diamant, Asterix, a third supported variety, and Hagrai.
Current candidate classes are Asterix, Diamant, and Lal Pakri. Lal Pakri was
selected because licensed labeled images are available. This is not a claim
that it is Bangladesh's third most popular variety. Cardinal ranks third in
the selected-area survey cited in `POTATO-PLANT-DATA-SOURCES-2026-12-06.md`,
but suitable Cardinal training photos have not been obtained.

Hagrai is pending labeled photos. It has no trained output. Never map an
unrecognized potato to Hagrai. Future Hagrai photos must record physical tuber
IDs and confirmed variety; all views of a tuber belong in one split.

## Candidate locations

- Variety dataset: `.ml-data/three-varieties/manifest.csv` and `sources.json`.
- Variety candidate: `.ml-data/candidates/three-varieties-20261206/`.
- Leaf dataset: `.ml-data/plant-recognition/manifest.csv` and `source_metadata.json`.
- Leaf candidate: `.ml-data/candidates/potato-plant-20261206/`.

Each candidate exports `model.onnx`, `model.json`, `model.pt`, and `metrics.json`.
Use the JSON class ordering, never hardcode the previous two-class order.
Datasets and weights stay on D: in ignored `.ml-data`; shipped assets are not
replaced by this training workflow.

## Camera routing

For a tuber photo, retain potato-presence checking before variety and condition
inference. On acceptance, use the variety candidate only for its listed classes.
Low confidence, ambiguous results, and unsupported varieties require an unknown
result. A softmax score alone does not reliably detect all unknown varieties.

For a leaf photo, use the leaf candidate to compare `other_plant` and
`potato_plant`. A potato-plant result must never run tuber-variety or
tuber-condition inference. It does not identify leaf disease.

The leaf model was trained on leaves from PlantVillage, not arbitrary objects.
It requires a leaf-photo route or a separately validated general input router.
Do not silently fall back to leaf classification after every rejected tuber:
an unrelated object can receive a high closed-set classification score.

## Tensor contract

Both candidates take float32 RGB, shape `[1, 3, 224, 224]`, NCHW. Apply EXIF
orientation, resize the full image to 224 square, divide pixel values by 255,
then normalize channels with means `[0.485, 0.456, 0.406]` and standard
deviations `[0.229, 0.224, 0.225]`. Input name is `image`; output `logits`.
Convert logits with stable softmax. Scores are not calibrated probabilities.

## Evaluation limits

The leaf split preserves publisher test membership and physical-leaf grouping
for development separation. Other crop leaves are negative examples.
Controlled leaf backgrounds do not establish recognition of whole plants,
mixed foliage, or distant fields outdoors.

The variety split uses approximate ten-minute capture groups. The publisher
did not retain physical tuber IDs and assigned varieties visually. Photos come
from one storage site. Treat dataset scores as image classification results,
not independent farm or specimen accuracy. The earlier two-class candidate
scored 69.3% on a later-session test; its validation score was much higher.
The three-class capture-group test has a different protocol and is not a
direct comparison or proof that this problem is resolved.

No automatic deployment is authorized by producing these candidates. Merge
with the teammate's camera work after checking real captures and unknowns.

## Completed run results

Both candidates completed eight epochs on CPU and exported successfully.

| Candidate | Training / validation / test photos | Reserved-test result |
| --- | --- | --- |
| Potato leaf vs other crop leaf | 2,540 / 634 / 793 | 784/793 correct (98.865%); potato recall 398/400; seven other leaves called potato |
| Asterix / Diamant / Lal Pakri | 4,667 / 1,112 / 801 | 776/801 correct (96.879%); balanced accuracy 96.759% |

The unsupported-variety check sampled 100 Rumana photos excluded from the
three-class training data. **77 received an incorrect known-variety answer
with softmax at least 0.95.** Do not use that score threshold as proof of
identity or relabel those answers Hagrai. Reliable unknown handling remains
unresolved. Collect additional unknown varieties or train/evaluate an explicit
rejection approach before automatically naming an arbitrary potato.

ONNX/PyTorch parity passed for both exports: maximum logit error below
0.000003 on the deterministic parity input. Four manifest checks passed:
path escape, duplicate pixels across splits, groups across splits, and missing
classes. Security review found no new remote execution, secret handling, or
web endpoints in these scripts; weights are loaded with `weights_only=True`,
archive extraction is restricted and checksum checked, and raw data remains
outside public assets.

PlantVillage source and leaf groups: https://huggingface.co/datasets/mohanty/PlantVillage
(CC BY-SA 3.0). Bogura tuber images:
https://data.mendeley.com/datasets/rgn2d2jb7f/1 (CC BY 4.0).
Preserve source/license attribution when distributing models and derived data.
