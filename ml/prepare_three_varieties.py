"""Prepare the three available variety labels; Hagrai requires future photos."""
import csv
import hashlib
import json
import random
import re
from collections import Counter, defaultdict
from pathlib import Path
from zipfile import ZipFile

ROOT = Path(".ml-data/three-varieties")
ARCHIVE = Path(".ml-data/variety/bogura.zip")
PREFIXES = {"BARI_Alu_7_Diamant": "diamant", "BARI_Alu_25_Asterix": "asterix", "Lal_Pakri": "lal_pakri"}


def main():
    if hashlib.sha256(ARCHIVE.read_bytes()).hexdigest() != "0d6ff2f249993a404d3b533b0247063e0f442e0c6267c24b23d7463645492662":
        raise ValueError("Archive checksum mismatch")
    ROOT.mkdir(parents=True, exist_ok=True)
    rows, groups = [], defaultdict(list)
    with ZipFile(ARCHIVE) as archive:
        for entry in archive.infolist():
            folder, separator, filename = entry.filename.partition("/")
            label = PREFIXES.get(folder.split("__")[0])
            if not label or not separator or not filename.lower().endswith(".jpg"):
                continue
            if not re.fullmatch(r"[A-Za-z0-9_.-]+\.jpg", filename, re.I) or entry.file_size > 25 * 1024 * 1024:
                raise ValueError("Unexpected archive entry")
            digits = "".join(re.findall(r"\d+", Path(filename).stem))
            if len(digits) < 12 or not digits.startswith(("202511", "202607")):
                raise ValueError(f"Unknown capture session: {filename}")
            target = ROOT / "images" / folder / filename
            target.parent.mkdir(parents=True, exist_ok=True)
            if not target.exists():
                target.write_bytes(archive.read(entry))
            group = f"{label}-{folder}-{digits[:11]}"
            row = {"path": target.relative_to(ROOT).as_posix(), "label": label,
                   "split": "train", "source": "bogura-rgn2d2jb7f-v1",
                   "license": "CC BY 4.0", "group": group}
            rows.append(row)
            groups[(label, folder)].append(row)
    rng = random.Random(42)
    for values in groups.values():
        keys = sorted({r["group"] for r in values})
        rng.shuffle(keys)
        if len(keys) < 3:
            raise ValueError("Each stratum requires at least three capture groups")
        size = max(1, round(len(keys) * .15))
        test_keys, val_keys = set(keys[:size]), set(keys[size:size * 2])
        for row in values:
            row["split"] = "test" if row["group"] in test_keys else "val" if row["group"] in val_keys else "train"
    with (ROOT / "manifest.csv").open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=("path", "label", "split", "source", "license", "group"))
        writer.writeheader()
        writer.writerows(rows)
    metadata = {"source": "https://data.mendeley.com/datasets/rgn2d2jb7f/1", "license": "CC BY 4.0",
                "classes": list(PREFIXES.values()), "pending_class": "hagrai",
                "limitations": ["Visual variety labels, physical tuber IDs unavailable.",
                    "Ten-minute capture groups approximate validation separation; physical tubers may overlap.",
                    "All splits use capture-time groups within one site, not independent tubers or farms.",
                    "Lal Pakri was selected for available labeled photos, not verified national popularity."],
                "counts": dict(Counter(r["split"] + "/" + r["label"] for r in rows))}
    (ROOT / "sources.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")
    print(json.dumps(metadata, indent=2))


if __name__ == "__main__":
    main()
