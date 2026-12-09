"""Refit the existing ONNX encoder's binary head, with reproducible held-out checks.

The feature extractor stays unchanged. No remote Python/checkpoints are executed.
Raw datasets and intermediate features remain in ignored .ml-data on D:.
"""
import hashlib
import io
import json
import random
import zipfile
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import onnx
import onnxruntime as ort
from onnx import helper, numpy_helper
from PIL import Image, ImageEnhance, ImageOps
from scipy.special import expit, logit
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import confusion_matrix
from sklearn.preprocessing import StandardScaler

from curate_tubers import HashTree

ROOT = Path('.ml-data/presence-refresh')
ORIGINAL = ROOT / 'original.onnx'
FEATURE = '/Flatten_output_0'
SEED = 20261130
LEGACY_REJECT_SCORE = .001


def export_refreshed(original, weights, bias):
    """Retain the original broad-object head as a conservative negative veto."""
    graph = onnx.ModelProto()
    graph.CopyFrom(original)
    graph.graph.node[-1].output[0] = 'legacy_logits'
    shift = float(logit(.95) - logit(LEGACY_REJECT_SCORE))
    for name, value in (
        ('refresh.weight', weights[None].astype(np.float32)),
        ('refresh.bias', np.array([bias], np.float32)),
        ('legacy.margin.weight', np.array([[-1, 1]], np.float32)),
        ('legacy.margin.bias', np.array([shift], np.float32)),
        ('refresh.zero', np.array(0, np.float32)),
    ):
        graph.graph.initializer.append(numpy_helper.from_array(value, name))
    graph.graph.node.extend([
        helper.make_node('Gemm', [FEATURE, 'refresh.weight', 'refresh.bias'], ['refresh_margin'], transB=1),
        helper.make_node('Gemm', ['legacy_logits', 'legacy.margin.weight', 'legacy.margin.bias'], ['legacy_margin'], transB=1),
        helper.make_node('Min', ['refresh_margin', 'legacy_margin'], ['final_margin']),
        helper.make_node('Mul', ['final_margin', 'refresh.zero'], ['zero_margin']),
        helper.make_node('Concat', ['zero_margin', 'final_margin'], ['logits'], axis=1),
    ])
    onnx.checker.check_model(graph)
    return graph


def pixel_data(path):
    with Image.open(path) as raw:
        image = ImageOps.exif_transpose(raw).convert('RGB')
        pixels = np.asarray(image.resize((224, 224), Image.Resampling.BILINEAR))
        small = np.asarray(image.convert('L').resize((9, 8)))
        dhash = int.from_bytes(np.packbits(small[:, 1:] > small[:, :-1]).tobytes(), 'big')
        return pixels, hashlib.sha256(pixels.tobytes()).hexdigest(), dhash


def fingerprint(row):
    _, digest, visual_hash = pixel_data(row['file'])
    return digest, visual_hash


def prepare():
    rng = random.Random(SEED)
    locks_file = ROOT / 'split-lock.json'
    locked = {(row['source'], row['source_id']): row['split'] for row in json.loads(locks_file.read_text())} if locks_file.exists() else {}
    rows = json.loads((ROOT / 'public-manifest.json').read_text())
    for row in rows:
        row['file'] = str(ROOT / row['file'])
        number = rng.random()
        row['split'] = 'train' if number < .8 else 'val' if number < .9 else 'test'
    fruit_root = Path('.ml-data/fruits360/Training')
    for folder in sorted(fruit_root.iterdir()):
        if not folder.is_dir():
            continue
        for path in sorted(folder.glob('*.jpg')):
            number = rng.random()
            rows.append({'file': str(path), 'label': int(folder.name.startswith('Potato') and 'Sweet' not in folder.name),
                         'category': folder.name, 'source': 'fruits360', 'license': 'CC BY-SA 4.0',
                         'source_id': path.relative_to(fruit_root).as_posix(),
                         'split': 'test' if folder.name == 'Ginger 2' else 'train' if number < .85 else 'val'})
    archive = Path('.ml-data/variety/bogura.zip')
    if not archive.is_file() or archive.stat().st_size != 540742370:
        raise FileNotFoundError('The complete verified Bogura archive is required')
    if archive.is_file() and archive.stat().st_size == 540742370:
        assert hashlib.sha256(archive.read_bytes()).hexdigest() == '0d6ff2f249993a404d3b533b0247063e0f442e0c6267c24b23d7463645492662'
        with zipfile.ZipFile(archive) as package:
            names = sorted(name for name in package.namelist() if name.lower().endswith('.jpg'))
            for name in names:
                target = ROOT / 'bogura' / (hashlib.sha256(name.encode()).hexdigest()[:20] + '.jpg')
                if not target.exists():
                    target.parent.mkdir(exist_ok=True)
                    with Image.open(io.BytesIO(package.read(name))) as image:
                        image.convert('RGB').save(target, quality=92)
                split = 'test' if '202607' in name else 'train' if rng.random() < .85 else 'val'
                rows.append({'file': str(target), 'label': 1, 'category': Path(name).parent.name,
                             'source': 'bogura', 'source_id': name, 'license': 'CC BY 4.0', 'split': split})
    # Protect existing browser fixtures and their near duplicates from fitting.
    exact, tree = set(), HashTree()
    for path in Path('tests/fixtures').glob('*.jpg'):
        _, digest, visual_hash = pixel_data(path)
        exact.add(digest)
        tree.add(visual_hash)
    for row in rows:
        row['split'] = locked.get((row['source'], row['source_id']), row['split'])
    rows.sort(key=lambda row: ({'test': 0, 'val': 1, 'train': 2}[row['split']],
                              0 if (row['source'], row['source_id']) in locked else 1, rng.random()))
    accepted, rejected = [], Counter()
    with ThreadPoolExecutor(max_workers=4) as pool:
        for index, (row, (digest, visual_hash)) in enumerate(zip(rows, pool.map(fingerprint, rows))):
            if digest in exact or tree.near(visual_hash, radius=4):
                rejected['duplicate_or_near_duplicate'] += 1
                continue
            exact.add(digest)
            tree.add(visual_hash)
            accepted.append({**row, 'sha256_pixels': digest, 'dhash': f'{visual_hash:016x}'})
            if index % 1000 == 0:
                print('Deduplicated', index, '/', len(rows), flush=True)
    assert len({row['sha256_pixels'] for row in accepted}) == len(accepted)
    (ROOT / 'manifest.json').write_text(json.dumps(accepted, indent=2))
    counts = Counter(row['split'] for row in accepted)
    print('Unique photos:', dict(counts), 'removed:', dict(rejected), flush=True)
    return accepted, dict(rejected), len(rows)


def metrics(scores, rows, threshold):
    labels = np.array([row['label'] for row in rows])
    prediction = scores >= threshold
    tn, fp, fn, tp = confusion_matrix(labels, prediction, labels=[0, 1]).ravel().tolist()
    return {'photos': len(rows), 'potato_photos': int(labels.sum()), 'other_photos': int((labels == 0).sum()),
            'accepted_potatoes': tp, 'missed_potatoes': fn, 'accepted_other_objects': fp, 'rejected_other_objects': tn,
            'potato_recall': tp / (tp + fn) if tp + fn else None,
            'other_rejection': tn / (tn + fp) if tn + fp else None}


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    if not ORIGINAL.exists():
        ORIGINAL.write_bytes(Path('public/models/potato_presence.onnx').read_bytes())
    rows, rejected, candidate_count = prepare()
    original = onnx.load(ORIGINAL)
    graph = onnx.load(ORIGINAL)
    graph.graph.output.append(helper.make_tensor_value_info(FEATURE, onnx.TensorProto.FLOAT, [1, 576]))
    feature_file = ROOT / 'encoder.onnx'
    onnx.save(graph, feature_file)
    options = ort.SessionOptions()
    options.intra_op_num_threads = 2
    options.inter_op_num_threads = 1
    session = ort.InferenceSession(str(feature_file), sess_options=options, providers=['CPUExecutionProvider'])
    cache_file = ROOT / 'features.npz'
    manifest_hash = hashlib.sha256(json.dumps(rows, sort_keys=True).encode() + ORIGINAL.read_bytes()).hexdigest()
    if cache_file.exists() and (ROOT / 'feature-key.txt').read_text() == manifest_hash:
        cache = np.load(cache_file)
        features, old_scores = cache['features'], cache['scores']
    else:
        reusable = {}
        previous_rows = ROOT / 'feature-rows.json'
        if cache_file.exists() and previous_rows.exists():
            prior = json.loads(previous_rows.read_text())
            prior_hash = hashlib.sha256(json.dumps(prior, sort_keys=True).encode() + ORIGINAL.read_bytes()).hexdigest()
            if prior_hash == (ROOT / 'feature-key.txt').read_text():
                cache = np.load(cache_file)
                reusable = {row['sha256_pixels']: (hidden, score) for row, hidden, score in zip(prior, cache['features'], cache['scores'])}
        features, old_scores = [], []
        for index, row in enumerate(rows):
            if row['sha256_pixels'] in reusable:
                hidden, score = reusable[row['sha256_pixels']]
            else:
                pixels, _, _ = pixel_data(row['file'])
                tensor = ((pixels.astype(np.float32) / 255 - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)).transpose(2, 0, 1)[None]
                logits, encoded = session.run(['logits', FEATURE], {session.get_inputs()[0].name: tensor})
                hidden, score = encoded[0], float(expit(logits[0, 1] - logits[0, 0]))
            features.append(hidden)
            old_scores.append(score)
            if index % 500 == 0:
                print('Encoded', index, '/', len(rows), flush=True)
        features, old_scores = np.array(features), np.array(old_scores)
        np.savez(cache_file, features=features, scores=old_scores)
        (ROOT / 'feature-key.txt').write_text(manifest_hash)
        previous_rows.write_text(json.dumps(rows))
    labels = np.array([row['label'] for row in rows])
    masks = {name: np.array([row['split'] == name for row in rows]) for name in ('train', 'val', 'test')}
    for name, mask in masks.items():
        assert min(np.bincount(labels[mask], minlength=2)) >= 5, f'{name} needs both classes'
    # Known training originals alone receive derived views. Their source photo
    # never crosses into validation/test, and views do not inflate photo counts.
    augmentation_file = ROOT / 'training-views.npz'
    if augmentation_file.exists() and (ROOT / 'training-views-key.txt').read_text() == manifest_hash:
        augmented = np.load(augmentation_file)['features']
    else:
        augmented = []
        for index, row in enumerate(row for row in rows if row['split'] == 'train'):
            pixels, _, _ = pixel_data(row['file'])
            image = Image.fromarray(pixels)
            background = tuple(int(value) for value in np.median(pixels[[0, -1]], axis=(0, 1)))
            padded = Image.new('RGB', (448, 448), background)
            padded.paste(image, (112, 112))
            exposed = ImageEnhance.Brightness(ImageOps.mirror(image)).enhance(.7 if index % 2 else 1.3)
            for view in (padded.resize((224, 224), Image.Resampling.BILINEAR), exposed):
                tensor = ((np.asarray(view).astype(np.float32) / 255 - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)).transpose(2, 0, 1)[None]
                augmented.append(session.run([FEATURE], {'image': tensor})[0][0])
            if index % 500 == 0:
                print('Training-only views', index, flush=True)
        augmented = np.array(augmented)
        np.savez(augmentation_file, features=augmented)
        (ROOT / 'training-views-key.txt').write_text(manifest_hash)
    fit_features = np.concatenate([features[masks['train']], augmented])
    fit_labels = np.concatenate([labels[masks['train']], np.repeat(labels[masks['train']], 2)])
    scaler = StandardScaler().fit(fit_features)
    best = None
    validation = [row for row in rows if row['split'] == 'val']
    for strength in (.01, .1, 1):
        model = LogisticRegression(C=strength, class_weight='balanced', max_iter=1500, random_state=SEED)
        model.fit(scaler.transform(fit_features), fit_labels)
        val_scores = model.predict_proba(scaler.transform(features[masks['val']]))[:, 1]
        # Choose settings only on validation; constrain false acceptance to <=2%.
        for threshold in np.linspace(.05, .99, 95):
            result = metrics(val_scores, validation, threshold)
            per_source = []
            for source in sorted({row['source'] for row in validation}):
                mask = np.array([row['source'] == source for row in validation])
                per_source.append(metrics(val_scores[mask], [row for row in validation if row['source'] == source], threshold))
            safe_sources = all(item['other_rejection'] >= .98 for item in per_source if item['other_photos'] >= 10)
            recalls = [item['potato_recall'] for item in per_source if item['potato_photos'] >= 10]
            quality = (min(recalls) + result['potato_recall']) / 2 if safe_sources else -1
            if best is None or quality > best[0]:
                best = quality, model, float(threshold), result, strength
    quality, model, threshold, val_metrics, strength = best
    assert quality >= 0, 'No validation setting met the false-acceptance requirement'
    weights = (model.coef_[0] / scaler.scale_).astype(np.float32)
    bias = float(model.intercept_[0] - np.dot(model.coef_[0] / scaler.scale_, scaler.mean_))
    # Retain the browser's 0.95 operating threshold; scores are not calibrated probabilities.
    bias += float(logit(.95) - logit(threshold))
    legacy_margin = np.log(np.clip(old_scores, 1e-300, 1)) - np.log(np.clip(1 - old_scores, 1e-300, 1))
    new_scores = np.minimum(expit(features @ weights + bias), expit(legacy_margin + logit(.95) - logit(LEGACY_REJECT_SCORE)))
    test_rows = [row for row in rows if row['split'] == 'test']
    test_scores = new_scores[masks['test']]
    report = {'method': 'frozen existing MobileNetV3 encoder; refitted logistic binary head',
              'candidate_images_before_augmentation_filter': candidate_count + 3465,
              'excluded_publisher_augmented_images': 3465,
              'source_revisions': {'fruits360': 'bed1c24ee70de1569272de3882fbde88211c08b5',
                                   'banglaveg': '92239166e5239797db1ccc3f898f99dbf0b9b5be',
                                   'potatocare_parquet_sha256': 'ba3c1f0bf697d8c4fb5d374ac358465af5a79d7719eff898939f90e0c50eb737'},
              'seed': SEED, 'original_sha256': hashlib.sha256(ORIGINAL.read_bytes()).hexdigest(),
              'counts': {name: int(mask.sum()) for name, mask in masks.items()}, 'removed': rejected,
              'training_only_derived_views': len(augmented),
              'legacy_negative_veto_score': LEGACY_REJECT_SCORE,
              'by_split_source_label': dict(Counter(f"{row['split']}/{row['source']}/{row['label']}" for row in rows)),
              'classifier_validation': val_metrics,
              'validation': metrics(new_scores[masks['val']], validation, .95),
              'selected_C': strength, 'fit_threshold': threshold, 'browser_threshold': .95,
              'selection_rule': 'maximize mean of worst-source and overall potato recall, subject to >=98% rejection in each validation source with >=10 negatives',
              'test_original': metrics(old_scores[masks['test']], test_rows, .95),
              'test_candidate': metrics(test_scores, test_rows, .95),
              'test_by_source': {source: metrics(test_scores[np.array([row['source'] == source for row in test_rows])],
                  [row for row in test_rows if row['source'] == source], .95) for source in sorted({row['source'] for row in test_rows})},
              'limits': ['Image-level splits do not establish independent tuber or field accuracy.',
                         'Near-duplicate filtering cannot recover missing physical specimen IDs.',
                         'Fruits360 contains correlated studio rotation frames and low-resolution photos.',
                         'Bogura was already used by the previous model; this is not a wholly new external test.',
                         'Source health labels are used only as potato-presence labels, not disease diagnoses.']}
    graph = export_refreshed(original, weights, bias)
    candidate = ROOT / 'candidate.onnx'
    onnx.save(graph, candidate)
    exported = ort.InferenceSession(str(candidate), sess_options=options, providers=['CPUExecutionProvider'])
    for index in np.flatnonzero(masks['test'])[:20]:
        pixels, _, _ = pixel_data(rows[index]['file'])
        tensor = ((pixels.astype(np.float32) / 255 - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)).transpose(2, 0, 1)[None]
        output = exported.run(None, {'image': tensor})[0][0]
        assert abs(float(expit(output[1] - output[0])) - float(new_scores[index])) < .0001, 'Export parity failed'
    report['candidate_sha256'] = hashlib.sha256(candidate.read_bytes()).hexdigest()
    report['export_parity_samples'] = 20
    (ROOT / 'report.json').write_text(json.dumps(report, indent=2))
    print(json.dumps(report, indent=2), flush=True)


if __name__ == '__main__':
    main()
