"""Compare plate detectors on annotated Indian images that were not used for training.

python evaluate_detector.py [runs/gujarat/weights/best.pt]
Reads the archives in data/datasets without extracting them.
"""

import sys
import xml.etree.ElementTree as ET
import zipfile
from pathlib import PurePosixPath

import cv2
import numpy as np

from recognition import overlap
from vision import MODEL, ROOT, create_detector

SETS = ["dataclusterlabs", "deepakat002", "gujarat-val"]


def samples(name):
    archive = "paneraghanshyam" if name == "gujarat-val" else name
    z = zipfile.ZipFile(ROOT / f"data/datasets/{archive}.zip")
    labels = {PurePosixPath(n).stem: n for n in z.namelist() if n.endswith((".txt", ".xml"))}
    for n in sorted(z.namelist()):
        stem = PurePosixPath(n).stem
        if not n.lower().endswith((".jpg", ".jpeg", ".png")) or stem not in labels:
            continue
        if name == "gujarat-val" and "/images/val/" not in n:
            continue
        img = cv2.imdecode(np.frombuffer(z.read(n), np.uint8), 1)
        h, w = img.shape[:2]
        label = labels[stem]
        if label.endswith(".xml"):
            truth = [
                [float(o.find("bndbox").findtext(k)) for k in ("xmin", "ymin", "xmax", "ymax")]
                for o in ET.fromstring(z.read(label)).iter("object")
            ]
        else:
            truth = []
            for row in z.read(label).decode().splitlines():
                if row.strip():
                    x, y, bw, bh = map(float, row.split()[1:5])
                    truth.append(
                        [(x - bw / 2) * w, (y - bh / 2) * h, (x + bw / 2) * w, (y + bh / 2) * h]
                    )
        yield img, truth


def score(predict, data):
    hits, total = [], 0
    for img, truth in data:
        total += len(truth)
        used = set()
        for conf, box in sorted(predict(img), reverse=True):
            best = max(
                ((overlap(box, t), i) for i, t in enumerate(truth) if i not in used), default=(0, None)
            )
            if best[0] >= 0.5:
                used.add(best[1])
            hits.append((conf, best[0] >= 0.5))
    hits.sort(reverse=True)
    correct = np.cumsum([ok for _, ok in hits])
    precision = correct / np.arange(1, len(hits) + 1)
    recall = correct / total
    envelope = np.maximum.accumulate(precision[::-1])[::-1]
    ap = float(np.sum(np.diff(recall, prepend=0) * envelope))
    kept = [ok for conf, ok in hits if conf >= 0.35]
    return ap, sum(kept) / max(1, len(kept)), sum(kept) / total, total


def pretrained():
    det = create_detector(
        MODEL, conf_thresh=0.01, providers=["CUDAExecutionProvider", "CPUExecutionProvider"]
    )

    def predict(img):
        out = []
        for d in det.predict(img):
            b = d.bounding_box
            out.append((float(d.confidence), [b.x1, b.y1, b.x2, b.y2]))
        return out

    return predict


def fine_tuned(weights):
    from ultralytics import YOLO

    model = YOLO(weights)

    def predict(img):
        boxes = model.predict(img, imgsz=640, conf=0.01, verbose=False)[0].boxes.data.cpu().tolist()
        return [(b[4], b[:4]) for b in boxes]

    return predict


if __name__ == "__main__":
    weights = sys.argv[1] if len(sys.argv) > 1 else "runs/gujarat/weights/best.pt"
    models = {"pretrained YOLOv9-s 608": pretrained(), "fine-tuned YOLO11n": fine_tuned(weights)}
    for name in SETS:
        data = list(samples(name))
        for label, predict in models.items():
            ap, p, r, total = score(predict, data)
            print(
                f"{name:16} {label:24} images={len(data):3} plates={total:3} "
                f"AP50={ap:.3f} precision@0.35={p:.3f} recall@0.35={r:.3f}",
                flush=True,
            )
