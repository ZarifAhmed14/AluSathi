"""Prepare attributed public tuber photos; keep raw data outside public assets."""
import hashlib
import io
import json
import random
import time
import urllib.error
import urllib.request
from urllib.parse import urlsplit
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageOps
import pyarrow.parquet as pq

ROOT = Path('.ml-data/presence-refresh')
SOURCE = 'https://huggingface.co/datasets/Project-AgML/vegetable_classification_bangladesh'


def get(url):
    parsed = urlsplit(url)
    if parsed.scheme != 'https' or parsed.hostname != 'datasets-server.huggingface.co':
        raise ValueError('Unexpected dataset download host')
    request = urllib.request.Request(url, headers={'User-Agent': 'AluSathi dataset research'})
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=40) as response:
                data = response.read(24 * 1024 * 1024 + 1)
            break
        except (urllib.error.URLError, TimeoutError) as error:
            if attempt == 4:
                raise
            retry = getattr(error, 'headers', {}).get('Retry-After', '0')
            delay = min(60, max(5 * 2 ** attempt, int(retry) if retry.isdigit() else 0))
            time.sleep(delay)
    if len(data) > 24 * 1024 * 1024:
        raise ValueError('Dataset image exceeds size limit')
    return data


def save_image(raw, filename):
    target = ROOT / filename
    target.parent.mkdir(parents=True, exist_ok=True)
    with Image.open(io.BytesIO(raw)) as photo:
        image = ImageOps.exif_transpose(photo).convert('RGB')
        if min(image.size) < 96:
            raise ValueError('Image too small')
        image.thumbnail((768, 768))
        image.save(target, quality=92)
    return filename


def main():
    ROOT.mkdir(parents=True, exist_ok=True)
    parquet = Path('.ml-data/potatocare.parquet')
    assert hashlib.sha256(parquet.read_bytes()).hexdigest() == 'ba3c1f0bf697d8c4fb5d374ac358465af5a79d7719eff898939f90e0c50eb737', 'Source checksum mismatch'
    table = pq.read_table(parquet)
    metadata = json.loads(table.schema.metadata[b'huggingface'])
    classes = metadata['info']['features']['label']['names']
    rows = []
    for index, row in enumerate(table.to_pylist()):
        category = classes[row['label']]
        original_name = row['image'].get('path') or ''
        if 'aug' in original_name.lower():
            continue
        # Blackleg can show stems; miscellaneous has ambiguous subjects.
        if category.lower().replace('_', ' ') in ('blackleg', 'miscellaneous'):
            continue
        filename = save_image(row['image']['bytes'], f'potatocare/{index:05}.jpg')
        rows.append({'file': filename, 'label': 1, 'source': 'potatocare', 'category': category,
                     'source_id': str(index), 'source_file': original_name, 'license': 'CC BY 4.0'})
    print('PotatoCare decoded:', len(rows), 'labels:', classes, flush=True)
    rows_file = ROOT / 'banglaveg-selected.json'
    if rows_file.exists():
        selected = json.loads(rows_file.read_text())
    else:
        def page(offset):
            url = 'https://datasets-server.huggingface.co/rows?dataset=Project-AgML/vegetable_classification_bangladesh&config=default&split=train&offset=' + str(offset) + '&length=100'
            return json.loads(get(url))
        pages = []
        for offset in range(0, 4319, 500):
            cache = ROOT / f'rows-{offset}.json'
            if cache.exists():
                data = json.loads(cache.read_text())
            else:
                data = page(offset)
                cache.write_text(json.dumps(data))
                time.sleep(3)
            pages.append(data)
            print('Fetched vegetable metadata:', offset, flush=True)
        candidates = [item for page_data in pages for item in page_data['rows']]
        labels = pages[0]['features'][1]['type']['names']
        rng = random.Random(20261130)
        rng.shuffle(candidates)
        counts, selected = {}, []
        for item in candidates:
            label = labels[item['row']['label']]
            if counts.get(label, 0) >= (60 if label == 'Potato' else 24):
                continue
            counts[label] = counts.get(label, 0) + 1
            selected.append({**item, 'category': label})
        rows_file.write_text(json.dumps(selected))
    # Additional phone photographs address the studio-background gap. Existing
    # held-out images keep their split; new images are split before fitting.
    labels = json.loads((ROOT / 'rows-0.json').read_text())['features'][1]['type']['names']
    known = {item['row_idx'] for item in selected}
    for offset in (900, 1100, 1200, 1300, 3700, 3800, 3900, 4100, 4200):
        cache = ROOT / f'rows-{offset}.json'
        if cache.exists():
            data = json.loads(cache.read_text())
        else:
            url = 'https://datasets-server.huggingface.co/rows?dataset=Project-AgML/vegetable_classification_bangladesh&config=default&split=train&offset=' + str(offset) + '&length=100'
            data = json.loads(get(url))
            cache.write_text(json.dumps(data))
            time.sleep(3)
        for item in data['rows']:
            category = labels[item['row']['label']]
            if item['row_idx'] not in known and category in ('Potato', 'Tomato'):
                selected.append({**item, 'category': category})
                known.add(item['row_idx'])
        print('Expanded phone-photo metadata:', offset, flush=True)
    rows_file.write_text(json.dumps(selected))
    def download(item):
        index, category = item['row_idx'], item['category']
        filename = f'banglaveg/{index:05}.jpg'
        if not (ROOT / filename).exists():
            save_image(get(item['row']['image']['src']), filename)
        return {'file': filename, 'label': int(category == 'Potato'), 'source': 'banglaveg',
                'category': category, 'source_id': str(index), 'license': 'CC BY 4.0'}
    failures = []
    def safe_download(item):
        try:
            return download(item)
        except Exception as error:
            failures.append({'row': item['row_idx'], 'error': type(error).__name__})
            return None
    with ThreadPoolExecutor(max_workers=8) as pool:
        for index, row in enumerate(pool.map(safe_download, selected)):
            if row:
                rows.append(row)
            if index % 100 == 0:
                print('BanglaVeg downloaded:', index, '/', len(selected), flush=True)
    (ROOT / 'public-manifest.json').write_text(json.dumps(rows, indent=2))
    (ROOT / 'download-failures.json').write_text(json.dumps(failures))
    print('Prepared', len(rows), 'photos; failed downloads:', len(failures), flush=True)


if __name__ == '__main__':
    main()
