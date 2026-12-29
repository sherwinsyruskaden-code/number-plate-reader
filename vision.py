import os
import string
import sys
from pathlib import Path

import cv2
import numpy as np

GPU_RUNTIME = Path(__file__).resolve().parent / ".local/gpu"
if (GPU_RUNTIME / "onnxruntime").is_dir() and os.getenv("PLATEREADER_CPU") != "1":
    # Load the CUDA DLLs supplied with PyTorch before importing ONNX Runtime.
    import torch

    if torch.cuda.is_available():
        sys.path.insert(0, str(GPU_RUNTIME))
import onnxruntime as ort
from open_image_models import create_detector
from open_image_models.detection.core import hub
from rapidocr_onnxruntime import RapidOCR

from recognition import normalize, overlap, plausible

ROOT = Path(__file__).resolve().parent
hub.MODEL_CACHE_DIR = ROOT / "models"
MODEL = "yolo-v9-s-608-license-plate-end2end"
os.environ["YOLO_CONFIG_DIR"] = str(ROOT / ".local")
cv2.setNumThreads(2)


def restrict_to_plate_characters(ocr):
    """The recogniser is multilingual; a registration only uses A-Z and 0-9."""
    decode = ocr.text_rec.postprocess_op
    index = {c: i for i, c in enumerate(decode.character)}
    keep = [index[c] for c in string.ascii_uppercase + string.digits]

    def only_plate_characters(preds, *args, **kwargs):
        out = np.zeros_like(preds)
        out[..., 0] = preds[..., 0]  # CTC blank
        out[..., keep] = preds[..., keep]
        for letter in string.ascii_uppercase:
            out[..., index[letter]] += preds[..., index[letter.lower()]]
        for row in out:
            idx = row.argmax(axis=1)
            mask = (idx != 0) & np.r_[True, idx[1:] != idx[:-1]]
            key = "".join(decode.character[i] for i in idx[mask])
            if key:
                ocr.glyphs[key] = row.max(axis=1)[mask].tolist()
        return decode(out, *args, **kwargs)

    ocr.glyphs = {}
    ocr.text_rec.postprocess_op = only_plate_characters


def valid(reading):
    return bool(plausible(normalize(reading[0])))


def split_row(img):
    """Emptiest row near the middle: the gap between the lines of a two-line plate."""
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    w = gray.shape[1]
    ink = np.abs(cv2.Sobel(gray[:, int(w * 0.08) : int(w * 0.92)], cv2.CV_32F, 1, 0)).mean(1)
    lo, hi = int(len(ink) * 0.35), int(len(ink) * 0.65)
    return lo + int(np.argmin(np.convolve(ink, np.ones(3) / 3, "same")[lo:hi]))


class Engine:
    def __init__(self, weights=None):
        self.name = MODEL
        self.custom = weights
        if weights:
            from ultralytics import YOLO

            self.det = YOLO(weights)
            self.name = Path(weights).name
        else:
            options = ort.SessionOptions()
            options.intra_op_num_threads = 3
            options.inter_op_num_threads = 1
            providers = ["CPUExecutionProvider"]
            if (
                "CUDAExecutionProvider" in ort.get_available_providers()
                and os.getenv("PLATEREADER_CPU") != "1"
            ):
                providers.insert(0, "CUDAExecutionProvider")
            self.det = create_detector(
                MODEL, conf_thresh=0.20, providers=providers, sess_options=options
            )
            self.name += " / " + self.det.model.get_providers()[0]
        self.ocr = RapidOCR(intra_op_num_threads=2, inter_op_num_threads=1)
        restrict_to_plate_characters(self.ocr)

    def detect(self, img):
        h, w = img.shape[:2]
        regions = [(0, 0, w, h)]
        if w > 1920:
            regions += [
                (int(w * x), int(h * y), int(w * 0.55), int(h * 0.55))
                for x in (0, 0.45)
                for y in (0, 0.45)
            ]
        boxes = []
        for x, y, r, s in regions:
            tile = img[y : y + s, x : x + r]
            if self.custom:
                predictions = (
                    self.det.predict(tile, imgsz=640, conf=0.35, verbose=False)[0]
                    .boxes.data.cpu()
                    .tolist()
                )
            else:
                predictions = []
                for d in self.det.predict(tile):
                    b = d.bounding_box
                    predictions.append([b.x1, b.y1, b.x2, b.y2, d.confidence])
            for a, b, c, d, score, *_ in predictions:
                if (
                    (x and a < 3)
                    or (y and b < 3)
                    or (x + r < w - 1 and c >= r - 3)
                    or (y + s < h - 1 and d >= s - 3)
                ):
                    continue
                box = [max(0, int(a + x)), max(0, int(b + y)), min(w, int(c + x)), min(h, int(d + y))]
                if box[2] - box[0] >= 15 and box[3] - box[1] >= 6:
                    boxes.append((float(score), box))
        keep = []
        for item in sorted(boxes, reverse=True):
            if all(overlap(item[1], b) < 0.35 for _, b in keep):
                keep.append(item)
        return keep

    def read(self, crop, enhance=False):
        """Return (text, score). Retries only when the first reading is not a sure plate."""
        self.ocr.glyphs.clear()
        best = self.read_lines(crop, enhance)
        if valid(best) and best[1] >= 0.9:
            return best
        h, w = crop.shape[:2]
        inner = crop[int(h * 0.1) : h - int(h * 0.1), int(w * 0.04) : w - int(w * 0.04)]
        best = max([best, self.read_lines(inner, enhance)], key=lambda r: (valid(r), r[1]))
        if (valid(best) and best[1] >= 0.9) or w / h >= 2.3:
            return best
        # Squarish plates are usually two lines: let text detection locate them.
        return max([best, self.read_detected(crop, enhance)], key=lambda r: (valid(r), r[1]))

    def glyph_scores(self, raw):
        # Multi-row and retried decodes can differ; never invent missing logits.
        return [v for token in raw.split() for v in self.ocr.glyphs.get(token, [])] or None

    def read_lines(self, crop, enhance):
        h, w = crop.shape[:2]
        img = prepare(crop, 80, enhance)
        if w / h >= 2.9:
            return self.recognise(img)
        y = split_row(img)
        two = join([self.recognise(img[: y + 2]), self.recognise(img[max(0, y - 2) :])])
        if w / h < 1.9:
            return two
        return max([self.recognise(img), two], key=lambda r: (valid(r), r[1]))

    def read_detected(self, crop, enhance):
        img = cv2.copyMakeBorder(prepare(crop, 96, enhance), 24, 24, 24, 24, cv2.BORDER_REPLICATE)
        found, _ = self.ocr(img, use_cls=False)
        if not found:
            return "", 0.0

        def height(box):
            return max(p[1] for p in box) - min(p[1] for p in box)

        tallest = max(height(box) for box, _, _ in found)
        lines = [f for f in found if height(f[0]) > 0.45 * tallest]
        lines.sort(
            key=lambda f: (round(min(p[1] for p in f[0]) / (tallest * 0.7)), min(p[0] for p in f[0]))
        )
        return join([(text, float(score)) for _, text, score in lines])

    def recognise(self, img):
        found, _ = self.ocr(img, use_det=False, use_cls=False)
        return (found[0][0], float(found[0][1])) if found else ("", 0.0)


def prepare(crop, height, enhance):
    h, w = crop.shape[:2]
    img = cv2.resize(crop, (max(32, int(height * w / h)), height), interpolation=cv2.INTER_CUBIC)
    if enhance:
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        img = cv2.cvtColor(cv2.createCLAHE(2, (6, 4)).apply(gray), cv2.COLOR_GRAY2BGR)
    return img


def join(parts):
    parts = [(t, s) for t, s in parts if t]
    if not parts:
        return "", 0.0
    return " ".join(t for t, _ in parts), float(np.mean([s for _, s in parts]))


def crop_at(img, box):
    a, b, c, d = box
    pad = max(1, int((d - b) * 0.07))
    return img[max(0, b - pad) : d + pad, max(0, a - pad) : c + pad].copy()


if __name__ == "__main__":
    import sys

    engine = Engine(sys.argv[1] if len(sys.argv) > 1 else None)
    print(engine.name, flush=True)
    for video, frames in [
        ("p30381636", [52, 156, 364, 468, 572]),
        ("p30628022", [30, 152]),
        ("p5009674", [131, 393]),
    ]:
        cap = cv2.VideoCapture(str(ROOT / f"data/videos/india/{video}.mp4"))
        for frame in frames:
            cap.set(1, frame)
            ok, img = cap.read()
            assert ok
            boxes = engine.detect(img)
            texts = [engine.read(crop_at(img, b)) for _, b in boxes]
            print(video, frame, len(boxes), [(normalize(t), round(c, 3)) for t, c in texts], flush=True)
        cap.release()
