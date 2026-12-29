"""Offline video analysis. No camera input or URL handling."""

import heapq
import json
import shutil
import subprocess
import time

import cv2
import numpy as np

from recognition import assign, merge, normalize


def probe(path):
    res = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-protocol_whitelist",
            "file",
            "-format_whitelist",
            "mov,avi",
            "-select_streams",
            "v:0",
            "-show_entries",
            "stream=width,height,avg_frame_rate,codec_name:format=duration,format_name",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        timeout=20,
        check=True,
    )
    info = json.loads(res.stdout)
    stream = info["streams"][0]
    w, h = stream["width"], stream["height"]
    sec = float(info["format"]["duration"])
    num, den = map(int, stream["avg_frame_rate"].split("/"))
    fps = num / den
    if not (
        0 < sec <= 300
        and 1 <= fps <= 120
        and 16 <= min(w, h)
        and max(w, h) <= 3840
        and min(w, h) <= 2160
    ):
        raise ValueError("Video outside duration, frame rate or dimension limits")
    return dict(width=w, height=h, fps=fps, seconds=sec)


READS = 18  # most OCR attempts per track
STYLE = {"confirmed": (130, 200, 20), "uncertain": (20, 170, 240), "unreadable": (170, 160, 150)}


def decode(path):
    cap = cv2.VideoCapture(str(path))
    if not cap.isOpened():
        raise ValueError("Decoder could not open this video")
    try:
        while True:
            ok, img = cap.read()
            if not ok:
                return
            yield img
    finally:
        cap.release()


def output_size(w, h):
    scale = min(1, 1600 / max(w, h))
    return scale, (int(w * scale) // 2 * 2, int(h * scale) // 2 * 2)


def process(path, folder, engine, progress):
    """Two passes: find and vote on plates, then draw the final decisions."""
    meta = probe(path)
    fps = meta["fps"]
    shutil.rmtree(folder, ignore_errors=True)  # no stale media from a failed attempt
    folder.mkdir(parents=True)
    total = int(meta["seconds"] * fps) or 1
    tracks, frames = analyse(path, engine, fps, total, progress)
    render(path, folder, tracks, fps, frames, progress)
    return tracks


def read_track(t, engine):
    """OCR the sharpest, largest crops of a finished track, in frame order."""
    for i, (q, frame, score, box, crop) in enumerate(sorted(t.pop("best"), key=lambda c: c[1])):
        raw, ocr = engine.read(crop, i % 3 == 2)
        glyphs = engine.glyph_scores(raw) if hasattr(engine, "glyph_scores") else None
        if glyphs and (
            len(glyphs) != len(raw.replace(" ", "")) or abs(sum(glyphs) / len(glyphs) - ocr) > 0.01
        ):
            glyphs = None
        t["reads"].append(
            dict(frame=frame, raw=raw, ocr=ocr, detector=score, box=box, quality=q, glyphs=glyphs)
        )


def analyse(path, engine, fps, total, progress):
    from vision import crop_at

    step = max(1, round(fps / 9))
    gap = max(2 * step, round(0.45 * fps))
    cap = cv2.VideoCapture(str(path))
    expected = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or total
    cap.release()
    tracks = []
    waiting = []  # tracks whose best crops have not been read yet
    index = 0
    last_time = 0
    for img in decode(path):
        if index % step == 0:
            for t, score, b in assign(tracks, engine.detect(img), index, gap):
                if "path" not in t:
                    t.update(path={}, best=[])
                    waiting.append(t)
                t["path"][index] = b
                if score < 0.35:
                    continue  # bridge a gap, never contribute an identity vote
                crop = crop_at(img, b)
                sharpness = cv2.Laplacian(crop, cv2.CV_64F).var()
                q = float(score * np.sqrt(crop.size) * (1 + np.log1p(sharpness)))
                t["quality"] = max(q, t["quality"])
                heapq.heappush(t["best"], (q, index, score, b, crop))
                if len(t["best"]) > READS:
                    heapq.heappop(t["best"])
            # A track that can no longer grow is read now, which frees its crops.
            for t in [t for t in waiting if index - t["end"] > gap]:
                read_track(t, engine)
                waiting.remove(t)
        index += 1
        if time.monotonic() - last_time > 1:
            progress(min(0.84, 0.85 * index / max(1, expected)))
            last_time = time.monotonic()
    for t in waiting:
        read_track(t, engine)
    if index == 0 or index < expected * 0.92:
        raise ValueError("Incomplete video decode")
    # Single low-information detector flashes are not stable sightings.
    return merge(
        [
            t
            for t in tracks
            if len(t["reads"]) >= 2 or (t["reads"][0]["ocr"] >= 0.92 and len(t["reads"][0]["raw"]) >= 7)
        ],
        fps,
    ), index


def best_read(t):
    """The evidence frame shown to the user: prefer one that supports the decision."""

    def rank(r):
        x, y, u, v = r["box"]
        supports = normalize(r["raw"]) == t["plate"]
        return supports, r["ocr"] * ((u - x) * (v - y)) ** 0.5 if supports else r.get("quality", 0)

    return max(t["reads"], key=rank)


def boxes_at(t, index, reach):
    """Box for a frame, interpolated between the sampled detections of a track."""
    path = t.get("path", {})
    if index in path:
        return path[index]
    before = max((f for f in path if f < index), default=None)
    after = min((f for f in path if f > index), default=None)
    if before is None or after is None or after - before > reach:
        return None
    k = (index - before) / (after - before)
    return [a + (b - a) * k for a, b in zip(path[before], path[after])]


def draw(view, box, scale, label, colour):
    x, y, u, v = (int(k * scale) for k in box)
    cv2.rectangle(view, (x, y), (u, v), colour, 2)
    (w, h), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.55, 1)
    top = max(h + 8, y - 4)
    cv2.rectangle(view, (x, top - h - 7), (x + w + 8, top + 3), (30, 24, 18), -1)
    cv2.putText(view, label, (x + 4, top - 3), cv2.FONT_HERSHEY_SIMPLEX, 0.55, colour, 1, cv2.LINE_AA)


def render(path, folder, tracks, fps, frames, progress):
    from vision import crop_at

    samples = {}
    for t in tracks:
        t["sample"] = str(t["track"])
        samples.setdefault(best_read(t)["frame"], []).append((t, best_read(t)["box"]))
    reach = max(2, round(0.45 * fps))
    writer = None
    index = 0
    last_time = 0
    code = None
    try:
        for img in decode(path):
            h, w = img.shape[:2]
            scale, size = output_size(w, h)
            if writer is None:
                writer = subprocess.Popen(
                    ["ffmpeg", "-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo"]
                    + ["-pix_fmt", "bgr24", "-s", f"{size[0]}x{size[1]}", "-r", str(fps), "-i", "pipe:0"]
                    + ["-an", "-c:v", "libx264", "-threads", "3", "-preset", "veryfast", "-crf", "21"]
                    + ["-pix_fmt", "yuv420p", "-movflags", "+faststart", str(folder / "annotated.mp4")],
                    stdin=subprocess.PIPE,
                )
            for t, box in samples.get(index, []):
                thumb = cv2.resize(img, size)
                draw(thumb, box, scale, t["plate"] or "unreadable", STYLE[t["status"]])
                if not cv2.imwrite(
                    str(folder / f"{t['sample']}.jpg"), crop_at(img, box)
                ) or not cv2.imwrite(str(folder / f"{t['sample']}-frame.jpg"), thumb):
                    raise IOError("Image write failed")
            view = cv2.resize(img, size)
            for t in tracks:
                box = boxes_at(t, index, reach)
                if box is None:
                    continue
                label = {"confirmed": t["plate"], "uncertain": f"? {t['plate']}"}.get(
                    t["status"], "unreadable"
                )
                draw(view, box, scale, label, STYLE[t["status"]])
            writer.stdin.write(view.tobytes())
            index += 1
            if time.monotonic() - last_time > 1:
                progress(min(0.99, 0.85 + 0.14 * index / max(1, frames)))
                last_time = time.monotonic()
    finally:
        if writer:
            try:
                writer.stdin.close()
                code = writer.wait(timeout=90)
            finally:
                if writer.poll() is None:
                    writer.kill()
                    writer.wait()
    if code != 0:
        raise RuntimeError("H.264 encoder failed")
