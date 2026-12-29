"""Read-only, paired demo benchmark. Only aggregate metrics may leave this machine."""

import csv
import json
import re
import shutil
import subprocess
import time
from collections import defaultdict
from pathlib import Path

import cv2
from sqlalchemy import text

from database import UPLOADS, db
from recognition import vote
from vision import Engine, crop_at, prepare


def deskew(img):
    import numpy as np

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    lines = cv2.HoughLinesP(
        cv2.Canny(gray, 60, 150),
        1,
        np.pi / 180,
        threshold=24,
        minLineLength=max(15, img.shape[1] // 3),
        maxLineGap=5,
    )
    if lines is not None:
        angles = [
            np.degrees(np.arctan2(d - b, c - a))
            for a, b, c, d in lines.reshape(-1, 4)
            if c > a and abs(d - b) < 0.28 * (c - a)
        ]
        if angles and abs(np.median(angles)) >= 1:
            h, w = img.shape[:2]
            img = cv2.warpAffine(
                img,
                cv2.getRotationMatrix2D((w / 2, h / 2), float(np.median(angles)), 1),
                (w, h),
                borderMode=cv2.BORDER_REPLICATE,
            )
    return cv2.addWeighted(img, 1.55, cv2.GaussianBlur(img, (0, 0), 1.2), -0.55, 0)


def tess(img):
    r = subprocess.run(
        [
            "tesseract",
            "stdin",
            "stdout",
            "--psm",
            "7",
            "-c",
            "tessedit_char_whitelist=ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
            "tsv",
        ],
        input=cv2.imencode(".png", prepare(img, 90, False))[1].tobytes(),
        capture_output=True,
        check=True,
        timeout=10,
    )
    words = [
        x
        for x in csv.DictReader(r.stdout.decode().splitlines(), delimiter="\t")
        if x["level"] == "5" and x["text"]
    ]
    return "".join(x["text"] for x in words), sum(float(x["conf"]) for x in words) / max(
        1, len(words)
    ) / 100


def summarise(data, truth):
    output = []
    for variant, byvideo in data.items():
        for name, tracks in byvideo.items():
            certain = {r["plate"] for r in truth if r["video"] == name and r["certainty"] == "certain"}
            other = [r["plate"] for r in truth if r["video"] == name and r["certainty"] != "certain"]
            decisions = [vote(t) for t in tracks.values()]
            found = {d["plate"] for d in decisions}
            linked = [d["plate"] for d in decisions if d["status"] == "confirmed"]
            output.append(
                dict(
                    method=variant,
                    video=name,
                    total=len(certain),
                    exact=len(certain & found),
                    confirmed=len(certain & set(linked)),
                    unknown=sum(
                        p not in certain and any(re.fullmatch(u, p) for u in other) for p in linked
                    ),
                    contradictions=sum(
                        p not in certain and not any(re.fullmatch(u, p) for u in other) for p in linked
                    ),
                    reads=sum(map(len, tracks.values())),
                )
            )
    return output


def benchmark():
    truth = list(csv.DictReader(open("data/eval/ground_truth.csv", encoding="utf8")))
    model = Engine()
    data = defaultdict(lambda: defaultdict(lambda: defaultdict(list)))
    start = time.perf_counter()
    for name in sorted({t["video"] for t in truth}):
        with db.connect() as c:
            rows = (
                c.execute(
                    text(
                        """select v.id,s.track,r.* from videos v join sightings s on s.job_id=v.id join plate_reads r on r.sighting_id=s.id where v.name=:n order by r.frame"""
                    ),
                    dict(n=name + ".mp4"),
                )
                .mappings()
                .all()
            )
        assert rows and len({r["id"] for r in rows}) == 1
        cap = cv2.VideoCapture(str(UPLOADS / str(rows[0]["id"])))
        last = -1
        for r in rows:
            while last < r["frame"]:
                assert cap.grab()
                last += 1
            ok, img = cap.retrieve()
            assert ok
            crop = crop_at(img, r["box"])
            n = len(data["Review"][name][r["track"]])
            methods = {
                "Review": (r["raw"], r["ocr"]),
                "Single line": model.recognise(prepare(crop, 80, False)),
                "Deskew": model.read(deskew(crop), n % 3 == 2),
                "Adaptive": model.read(crop, n % 3 == 2),
            }
            if shutil.which("tesseract"):
                methods["Tesseract 5"] = tess(crop)
            for method, (raw, score) in methods.items():
                data[method][name][r["track"]].append(
                    dict(frame=last, raw=raw, ocr=score, detector=r["detector"])
                )
        cap.release()
        Path(".local/paired.json").write_text(json.dumps(data))
        print(name, len(rows), time.perf_counter() - start, flush=True)
    return data, truth


if __name__ == "__main__":
    data, truth = benchmark()
    print(json.dumps(summarise(data, truth)))
