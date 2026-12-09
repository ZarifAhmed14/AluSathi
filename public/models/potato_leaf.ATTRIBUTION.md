# Training data attribution

This candidate is a MobileNetV3-Small leaf classifier initialized from the
earlier AluSathi leaf checkpoint and fine-tuned on an expanded source mixture.
Source dataset licences and citations must accompany distributed data/model
artifacts as applicable.

- PlantVillage, Mohanty, Hughes and Salathe: CC BY-SA 3.0,
  https://huggingface.co/datasets/mohanty/PlantVillage .
- Shabrina et al., Potato Leaf Disease Dataset in Uncontrolled Environment:
  CC BY 4.0, https://data.mendeley.com/datasets/ptz377bwb8/1 . Mirror:
  https://huggingface.co/datasets/Project-AgML/potato_leaf_disease_classification .
- Singh et al., PlantDoc: CC BY 4.0,
  https://github.com/pratikkayal/PlantDoc-Object-Detection-Dataset .
- Banu and Deb, BARI Potato Leaf Disease Dataset: CC BY 4.0,
  https://data.mendeley.com/datasets/d5b3fzpw3g/1 . Used for external evaluation
  only, never fitting or checkpoint selection.

Source manifests, filenames, split assignments and duplicate audit are in
`.ml-data/plant-expanded/`. Results and limitations are in
`docs/POTATO-LEAF-EXPANSION-2026-12-06.md` and adjacent `comparison.json`.
In particular, mixed-scene PlantDoc other-plant false positives are 28/220.
Results do not establish general real-phone or independent-farm performance.
