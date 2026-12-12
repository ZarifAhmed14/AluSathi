Photo sources for scanner tests:

- `leaf-field-potato.jpg`: Shabrina et al. uncontrolled potato-leaf dataset, original `1692332350433.jpg`, [Mendeley ptz377bwb8/1](https://data.mendeley.com/datasets/ptz377bwb8/1), [AgML mirror](https://huggingface.co/datasets/Project-AgML/potato_leaf_disease_classification), CC BY 4.0; resized by the preparation pipeline.
- `leaf-other-plant.jpg`: PlantVillage Apple scab `06cf74b6-d895-4a09-b3b1-bc63579f8c33___FREC_Scab 3128.JPG`, [author release](https://huggingface.co/datasets/mohanty/PlantVillage), CC BY-SA 3.0; resized and JPEG encoded. Wiring fixtures do not establish dataset accuracy.

- `potato-diamant.jpg` and `potato-diamant-side.jpg`: two source photos from [Multi-view RGB image dataset of four potato varieties](https://data.mendeley.com/datasets/rgn2d2jb7f/1), CC BY 4.0. Used as model-wiring fixtures, not independent accuracy evidence.
- `not-potato-orange.jpg`: photo by [projectart69 on Flickr](https://www.flickr.com/photos/projectart69/8662529759/), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/). Distributed in [COCO 2017 validation](https://cocodataset.org/#download) as image `000000290081.jpg`; no changes to the photo.

- `not-potato-onion.jpg`: Colin, [Onion on White](https://commons.wikimedia.org/wiki/File:Onion_on_White.JPG), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).
- `not-potato-apple.jpg`: Abhijit Tembhekar, [Red Apple](https://commons.wikimedia.org/wiki/File:Red_Apple.jpg), [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/).
- `potato-mixed-varieties.jpg`: Scott Bauer / USDA ARS, [Patates](https://commons.wikimedia.org/wiki/File:Patates.jpg), public domain.

These three Wikimedia thumbnails are regression examples used during development, not an independent test set. Original URLs and image hashes are in `scanner-sources.json`.
