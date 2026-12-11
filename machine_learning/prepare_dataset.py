"""Convert labeled RDD2022 Pascal VOC images into a grouped one-class dataset."""
import argparse
from collections import Counter, defaultdict
import hashlib
from pathlib import Path
import random
import re
import shutil
import xml.etree.ElementTree as ET

from PIL import Image
import yaml


class Groups:
    def __init__(self):
        self.parent = {}

    def find(self, key):
        self.parent.setdefault(key, key)
        while self.parent[key] != key:
            self.parent[key] = self.parent[self.parent[key]]
            key = self.parent[key]
        return key

    def join(self, a, b):
        self.parent[self.find(a)] = self.find(b)


def labels(annotation, width, height):
    document = ET.parse(annotation).getroot()
    if (int(document.findtext("size/width")), int(document.findtext("size/height"))) != (width, height):
        raise ValueError("Annotation dimensions differ from image")
    output = []
    for item in document.findall("object"):
        if item.findtext("name", "").strip().upper() != "D40":
            continue
        x1, y1, x2, y2 = (float(item.findtext("bndbox/" + key)) for key in ("xmin", "ymin", "xmax", "ymax"))
        if not 0 <= x1 < x2 <= width or not 0 <= y1 < y2 <= height:
            raise ValueError("Invalid D40 bounding box")
        values = [(x1+x2)/(2*width), (y1+y2)/(2*height), (x2-x1)/width, (y2-y1)/height]
        output.append("0 " + " ".join(f"{value:.8f}" for value in values))
    return output


def difference_hash(image):
    pixels = list(image.convert("L").resize((9,8),Image.Resampling.LANCZOS).getdata())
    return sum((pixels[row*9+column] > pixels[row*9+column+1]) << (row*8+column)
               for row in range(8) for column in range(8))


def annotation_for(image):
    for parent in list(image.parents)[:3]:
        for directory in ("annotations/xmls", "annotations", "xmls"):
            candidate = parent / directory / image.with_suffix(".xml").name
            if candidate.is_file():
                return candidate
    sibling = image.with_suffix(".xml")
    return sibling if sibling.is_file() else None


def prepare(source, destination, seed):
    source, destination = source.resolve(), destination.resolve()
    if destination == source or destination.is_relative_to(source):
        raise ValueError("Choose a destination outside the original dataset.")
    if destination.exists() and any(destination.iterdir()):
        raise ValueError("Choose an empty destination to avoid mixing old splits.")
    stats, groups = Counter(), Groups()
    samples, hashes, exact = {}, defaultdict(list), {}
    for image in sorted(source.rglob("*")):
        if image.suffix.lower() not in (".jpg", ".jpeg", ".png"):
            continue
        xml = annotation_for(image)
        if not xml:
            stats["missing_annotations"] += 1
            continue
        raw = image.read_bytes()
        key = image.relative_to(source).as_posix()
        try:
            with Image.open(image) as decoded:
                decoded.load()
                lines = labels(xml, *decoded.size)
                dhash = difference_hash(decoded)
        except (OSError, ValueError, TypeError, ET.ParseError):
            stats["invalid"] += 1
            continue
        digest = hashlib.sha256(raw).hexdigest()
        groups.find(key)
        if digest in exact:
            original = exact[digest]
            groups.join(key, original)
            if lines and not samples[original][1]:
                samples[original] = (image, lines, digest)
            stats["exact_duplicates"] += 1
        else:
            exact[digest] = key
            samples[key] = (image, lines, digest)
        match = re.fullmatch(r"(.+?)[_-](\d+)", image.stem)
        if match:
            prefix, position = match.groups()
            # Sequential names lack route identifiers in parts of RDD2022.
            # Keep contiguous blocks together and link perceptual matches across blocks.
            groups.join(key, f"sequence:{image.parent}:{prefix}:{int(position)//100}")
        for band in range(4):
            bucket = hashes[(band, (dhash >> (band*16)) & 65535)]
            for prior_hash, prior_key in bucket:
                if (prior_hash ^ dhash).bit_count() <= 3:
                    groups.join(key, prior_key)
            if not any(prior_hash == dhash for prior_hash, _ in bucket):
                bucket.append((dhash,key))
    buckets = defaultdict(list)
    for key, sample in samples.items():
        buckets[groups.find(key)].append(sample)
    sets = list(buckets.values())
    if len(sets) < 3:
        raise ValueError("At least three independent image groups are required.")
    random.Random(seed).shuffle(sets)
    sets.sort(key=len, reverse=True)
    fractions = dict(train=.7, val=.2, test=.1)
    remaining = list(fractions)
    assigned = defaultdict(list)
    for index, batch in enumerate(sets):
        if len(sets)-index == len(remaining):
            chosen = remaining[0]
        else:
            chosen = max(fractions, key=lambda split: fractions[split]*len(samples)-len(assigned[split]))
        assigned[chosen].extend(batch)
        if chosen in remaining:
            remaining.remove(chosen)
    for split, items in assigned.items():
        if not any(lines for _, lines, _ in items):
            raise ValueError(f"{split} has no D40 examples. Use a broader labeled source.")
    for split, items in assigned.items():
        images = destination / "images" / split
        targets = destination / "labels" / split
        images.mkdir(parents=True)
        targets.mkdir(parents=True)
        for image, lines, digest in items:
            shutil.copyfile(image, images / (digest+image.suffix.lower()))
            (targets / (digest+".txt")).write_text("\n".join(lines), encoding="utf-8")
        stats[f"{split}_images"] = len(items)
        stats[f"{split}_negatives"] = sum(not lines for _, lines, _ in items)
        stats[f"{split}_boxes"] = sum(len(lines) for _, lines, _ in items)
    manifest = {"path":destination.as_posix(),"train":"images/train","val":"images/val","test":"images/test","names":{0:"pothole"}}
    (destination / "data.yaml").write_text(yaml.safe_dump(manifest,sort_keys=False),encoding="utf-8")
    print(dict(stats))


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("--output",type=Path,default=Path(__file__).parent/"dataset")
    cli.add_argument("--seed",type=int,default=42)
    args = cli.parse_args()
    prepare(args.source,args.output,args.seed)
