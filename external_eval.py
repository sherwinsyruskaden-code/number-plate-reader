"""Source-separated detection stress test. No training; no exported images."""

import json
import time

import cv2
import numpy as np

from evaluate_detector import fine_tuned, pretrained, samples, score
from recognition import overlap
from vision import ROOT


def dhash(img):
    small = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2GRAY), (17, 16), interpolation=cv2.INTER_AREA)
    return int.from_bytes(np.packbits(small[:, 1:] > small[:, :-1]).tobytes(), "big")


def external():
    seen = [
        dhash(cv2.imread(str(p)))
        for p in sorted((ROOT / "data/gujarat/images").glob("*/*"))
        if p.is_file()
    ]
    for im, boxes in samples("kedarsai"):
        h, w = im.shape[:2]
        if not boxes or any(
            (r - left) * (b - t) > 0.25 * w * h or r <= left or b <= t for left, t, r, b in boxes
        ):
            continue
        sig = dhash(im)
        if any((sig ^ s).bit_count() <= 14 for s in seen):
            continue
        seen.append(sig)
        yield im, boxes


def tiled(predict, img):
    h, w = img.shape[:2]
    candidates = predict(img)
    for x in (0, int(0.4 * w)):
        for y in (0, int(0.4 * h)):
            for conf, (left, t, r, b) in predict(img[y : y + int(0.6 * h), x : x + int(0.6 * w)]):
                candidates.append((conf, [left + x, t + y, r + x, b + y]))
    out = []
    for p in sorted(candidates, reverse=True):
        if all(overlap(p[1], k[1]) < 0.35 for k in out):
            out.append(p)
    return out


def run():
    data = list(external())
    print("Images", len(data), flush=True)
    base = pretrained()
    rows = []
    for label, predict in [
        ("YOLOv9-s", base),
        ("YOLOv9-s tiled", lambda img: tiled(base, img)),
        ("YOLO11n Gujarat", fine_tuned("runs/gujarat/weights/best.pt")),
    ]:
        start = time.perf_counter()
        ap, p, r, n = score(predict, data)
        row = dict(
            dataset="Kedarsai scenes",
            model=label,
            images=len(data),
            boxes=n,
            ap=round(ap, 4),
            precision=round(p, 4),
            recall=round(r, 4),
            ms=round((time.perf_counter() - start) * 1000 / len(data), 1),
        )
        rows.append(row)
        print(row, flush=True)
    (ROOT / ".local/external.json").write_text(json.dumps(rows))


if __name__ == "__main__":
    run()
