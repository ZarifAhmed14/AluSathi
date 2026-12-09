"""Expand attributed leaf photos while preserving the previous test membership."""
import argparse
import csv
import hashlib
import io
import json
import random
import shutil
import time
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import quote
from urllib.request import Request, urlopen

import numpy as np
from PIL import Image, ImageOps
from curate_tubers import HashTree

ROOT = Path(".ml-data/plant-expanded")
OLD = Path(".ml-data/plant-recognition")
FIELDS = ("path", "label", "split", "source", "license", "group", "source_path")


def get(url):
    if not url.startswith("https://raw.githubusercontent.com/"):
        raise ValueError("Unexpected photo host")
    for attempt in range(3):
        try:
            with urlopen(Request(url, headers={"User-Agent": "AluSathi leaf research"}), timeout=25) as response:
                data = response.read(25 * 1024 * 1024 + 1)
                if len(data) > 25 * 1024 * 1024:
                    raise ValueError("Download too large")
                return data
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def write_manifest(path, rows):
    with path.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=FIELDS, extrasaction="ignore")
        writer.writeheader()
        writer.writerows(rows)


def fetch():
    ROOT.mkdir(parents=True, exist_ok=True)
    old = list(csv.DictReader((OLD / "manifest.csv").open(encoding="utf-8")))
    rows = [{**r, "path": str((OLD / r["path"]).resolve()), "local_file": str((OLD / r["path"]).resolve())} for r in old]
    used = {r["source_path"] for r in old}
    locks = {r["group"]: r["split"] for r in old}
    leaf_map = json.loads((OLD / "leaf-map.json").read_text())
    rng = random.Random(20261206)
    for publisher_split in ("train", "test"):
        names = (OLD / f"publisher_{publisher_split}.txt").read_text().splitlines()
        rng.shuffle(names)
        negative_count = 0
        limit = 5000 if publisher_split == "train" else 1500
        for name in names:
            if name in used or not name.startswith("raw/color/"):
                continue
            potato = name.startswith("raw/color/Potato___")
            if not potato and negative_count >= limit:
                continue
            key = Path(name).stem.split("___")[-1].lower().split("copy")[0].strip()
            groups = [g for g in leaf_map.get(key, []) if g.split(":::")[0] == name.split("/")[2]]
            if not groups:
                continue
            group = "|".join(sorted(groups))
            split = "test" if publisher_split == "test" else ("val" if int(hashlib.sha256(group.encode()).hexdigest()[:8], 16) % 5 == 0 else "train")
            if group in locks and locks[group] != split:
                continue
            rows.append(dict(path="images/pv-" + hashlib.sha256(name.encode()).hexdigest() + ".jpg",
                label="potato_plant" if potato else "other_plant", split=split, source="PlantVillage",
                license="CC BY-SA 3.0", group=group, source_path=name,
                url="https://raw.githubusercontent.com/spMohanty/PlantVillage-Dataset/master/" + quote(name, safe="/")))
            if not potato:
                negative_count += 1
    for split, folder in (("train", "TRAIN"), ("test", "TEST")):
        base = "https://raw.githubusercontent.com/pratikkayal/PlantDoc-Object-Detection-Dataset/master/"
        text = get(base + f"{split}_labels.csv").decode("utf-8-sig")
        (ROOT / f"plantdoc_{split}_labels.csv").write_text(text, encoding="utf-8")
        labels = defaultdict(set)
        for row in csv.DictReader(io.StringIO(text)):
            labels[row["filename"]].add(row["class"].lower())
        items = sorted(labels.items())
        rng.shuffle(items)
        negatives = 0
        for filename, categories in items:
            potato = any("potato" in c for c in categories)
            if not potato and split == "train" and negatives >= 1200:
                continue
            if "/" in filename or "\\" in filename or not categories:
                raise ValueError("Unexpected annotation filename")
            group = hashlib.sha256(filename.lower().encode()).hexdigest()
            assigned = "test" if split == "test" else ("val" if int(group[:8], 16) % 5 == 0 else "train")
            rows.append(dict(path=f"images/pd-{group}.jpg", label="potato_plant" if potato else "other_plant",
                split=assigned, source="PlantDoc", license="CC BY 4.0", group=group,
                source_path=f"{folder}/{filename}", url=base + folder + "/" + quote(filename, safe="")))
            if not potato:
                negatives += 1
    def download(row):
        if row.get("local_file"):
            return row
        target = ROOT / row["path"]
        try:
            if not target.exists():
                with Image.open(io.BytesIO(get(row["url"]))) as raw:
                    image = ImageOps.exif_transpose(raw).convert("RGB")
                    image.thumbnail((512, 512))
                    target.parent.mkdir(parents=True, exist_ok=True)
                    image.save(target, quality=95)
            return row
        except Exception as error:
            return {"failed": row["source_path"], "error": type(error).__name__}
    accepted, failed = [], []
    with ThreadPoolExecutor(max_workers=12) as pool:
        for index, row in enumerate(pool.map(download, rows), 1):
            (failed if "failed" in row else accepted).append(row)
            if index % 500 == 0:
                print(f"Prepared {index}/{len(rows)}", flush=True)
    write_manifest(ROOT / "supplementary.csv", accepted)
    (ROOT / "download-failures.json").write_text(json.dumps(failed, indent=2), encoding="utf-8")
    print("Supplementary counts:", Counter((r["source"], r["split"], r["label"]) for r in accepted), flush=True)


def merge(manifests):
    candidates = []
    for manifest in [ROOT / "supplementary.csv"] + manifests:
        with manifest.open(encoding="utf-8-sig") as handle:
            for row in csv.DictReader(handle):
                path = Path(row["path"])
                row["file"] = path if path.is_absolute() else (manifest.parent / path).resolve()
                candidates.append(row)
    # Holdout rows get first choice; training near-copies are discarded.
    order = {"external_test": -1, "test": 0, "val": 1, "train": 2}
    candidates.sort(key=lambda r: (order[r["split"]], r["source"], r["source_path"]))
    trees, exact, locks, accepted, dropped = HashTree(), set(), {}, [], Counter()
    output = ROOT / "curated"
    output.mkdir(parents=True, exist_ok=True)
    for row in candidates:
        with Image.open(row["file"]) as raw:
            image = ImageOps.exif_transpose(raw).convert("RGB")
            array = np.asarray(image.resize((224, 224)), dtype=np.uint8)
            digest = hashlib.sha256(array.tobytes()).hexdigest()
            small = np.asarray(image.convert("L").resize((9, 8)))
            visual = int.from_bytes(np.packbits(small[:, 1:] > small[:, :-1]).tobytes(), "big")
        key = (row["source"], row["group"])
        if key in locks and locks[key] != row["split"]:
            dropped["group_cross_split"] += 1
            continue
        if digest in exact or trees.near(visual, radius=2):
            dropped["duplicate_or_near_duplicate"] += 1
            continue
        target = output / "images" / f"{digest}.jpg"
        target.parent.mkdir(parents=True, exist_ok=True)
        if not target.exists():
            shutil.copyfile(row["file"], target)
        accepted.append({**row, "path": target.relative_to(output).as_posix()})
        exact.add(digest)
        trees.add(visual)
        locks[key] = row["split"]
    write_manifest(output / "manifest.csv", [r for r in accepted if r["split"] != "external_test"])
    write_manifest(output / "external-manifest.csv", [r for r in accepted if r["split"] == "external_test"])
    report = {"counts": dict(Counter(r["split"] + "/" + r["label"] for r in accepted)),
        "sources": dict(Counter(r["source"] for r in accepted)), "dropped": dict(dropped),
        "deduplication": "224px pixel SHA256 plus 64bit dHash distance <=2; test then val before train",
        "limitations": "Perceptual filtering is approximate. Field specimen IDs may be unavailable; no independent farm accuracy claim."}
    (output / "audit.json").write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2), flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=("fetch", "merge"))
    parser.add_argument("--manifest", type=Path, action="append", default=[])
    args = parser.parse_args()
    fetch() if args.action == "fetch" else merge(args.manifest)
