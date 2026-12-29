"""Compare which frames are worth reading, on the labelled development clips.

Every detected crop is read once; each policy then votes on a subset. These are the
clips the method was developed on, so this is a development measurement only.
"""

import csv
import json
import re
import time
from collections import defaultdict
from pathlib import Path

import cv2
import numpy as np

import pipeline
from recognition import merge, vote
from vision import Engine

N = 18


def top(reads, key, n=N):
    return sorted(reads, key=key, reverse=True)[:n]


def spaced(reads, n=N):
    if len(reads) <= n:
        return reads
    return [reads[round(i)] for i in np.linspace(0, len(reads) - 1, n)]


def diverse(reads, n=N):
    """The best crop from each of n equal slices of the pass."""
    if len(reads) <= n:
        return reads
    return [max(part, key=lambda r: r["quality"]) for part in np.array_split(np.array(reads, object), n)]


POLICIES = {
    "Quality top 18 (current)": lambda r: top(r, lambda x: x["quality"]),
    "Evenly spaced 18": spaced,
    "Time diverse 18": diverse,
    "Sharpest 18": lambda r: top(r, lambda x: x["sharpness"]),
    "Largest 18": lambda r: top(r, lambda x: x["area"]),
    "Quality top 9": lambda r: top(r, lambda x: x["quality"], 9),
    "Every detected frame": lambda r: r,
}


def distance(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        prev, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            prev, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, prev + (x != y))
    return row[-1]


def collect():
    """Read every crop of every track once."""
    detail = {}
    original = pipeline.read_track

    def read_track(t, engine):
        detail.update(
            {
                (t["track"], frame): dict(
                    sharpness=float(cv2.Laplacian(crop, cv2.CV_64F).var()),
                    area=int(crop.shape[0] * crop.shape[1]),
                )
                for _, frame, _, _, crop in t["best"]
            }
        )
        original(t, engine)

    pipeline.read_track, pipeline.READS, pipeline.merge = read_track, 10**6, lambda tracks, fps: tracks
    engine = Engine()
    truth = list(csv.DictReader(open("data/eval/ground_truth.csv", encoding="utf-8")))
    videos = {}
    for name in sorted({t["video"] for t in truth}):
        path = Path("data/videos/india") / (name + ".mp4")
        meta = pipeline.probe(path)
        detail.clear()
        start = time.perf_counter()
        tracks, _ = pipeline.analyse(
            path, engine, meta["fps"], int(meta["seconds"] * meta["fps"]), lambda p: None
        )
        for t in tracks:
            for r in t["reads"]:
                r.update(detail[(t["track"], r["frame"])])
        videos[name] = dict(fps=meta["fps"], tracks=tracks)
        print(
            name,
            len(tracks),
            sum(len(t["reads"]) for t in tracks),
            round(time.perf_counter() - start),
            flush=True,
        )
    return videos, truth


def score(videos, truth, policy):
    total = defaultdict(float)
    for name, video in videos.items():
        tracks = [
            dict(t, reads=sorted(policy(t["reads"]), key=lambda r: r["frame"]), path={})
            for t in video["tracks"]
        ]
        merged = merge(tracks, video["fps"])
        certain = {t["plate"] for t in truth if t["video"] == name and t["certainty"] == "certain"}
        unsure = [t["plate"] for t in truth if t["video"] == name and t["certainty"] != "certain"]
        found = [vote(t["reads"]) for t in merged]
        confirmed = [f["plate"] for f in found if f["status"] == "confirmed"]
        texts = [f["plate"] for f in found if f["plate"]]
        total["plates"] += len(certain)
        total["confirmed"] += len(certain & set(confirmed))
        total["exact"] += len(certain & set(texts))
        total["contradictions"] += sum(
            p not in certain and not any(re.fullmatch(u, p) for u in unsure) for p in confirmed
        )
        total["characters"] += sum(len(p) for p in certain)
        total["correct_characters"] += sum(
            max(0, len(p) - min((distance(p, t) for t in texts), default=len(p))) for p in certain
        )
        total["reads"] += sum(len(t["reads"]) for t in tracks)
    out = {k: int(v) for k, v in total.items()}
    out["character_accuracy"] = round(total["correct_characters"] / total["characters"], 4)
    return out


def main():
    videos, truth = collect()
    selection = [dict(policy=k, **score(videos, truth, v)) for k, v in POLICIES.items()]
    for row in selection:
        print(row, flush=True)
    snapshot = Path("evaluation.json")
    data = json.loads(snapshot.read_text(encoding="utf-8"))
    data["selection"] = selection
    history = Path("runs/gujarat/results.csv")
    if history.is_file():
        data["training"] = [
            dict(
                epoch=int(float(r["epoch"])),
                map50=round(float(r["metrics/mAP50(B)"]), 4),
                map5095=round(float(r["metrics/mAP50-95(B)"]), 4),
                box_loss=round(float(r["val/box_loss"]), 4),
            )
            for r in ({k.strip(): v for k, v in row.items()} for row in csv.DictReader(history.open()))
        ]
    snapshot.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    main()
