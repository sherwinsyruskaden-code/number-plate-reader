"""Read models for the dashboard, evidence export and explicit deletion."""

import csv
import hashlib
import html
import json
import shutil
import subprocess
import tempfile
import zipfile
from collections import Counter, defaultdict
from datetime import date, datetime, timezone
from pathlib import Path
from uuid import UUID

import cv2
import numpy as np
from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel
from sqlalchemy import text
from starlette.background import BackgroundTask

import database
from common import SELECT, media, one, rows
from database import OUTPUTS, UPLOADS, db
from recognition import normalize, plausible, vote

router = APIRouter(prefix="/api")
QUALITY_HEIGHT = 64


@router.get("/health")
def health():
    key = 815014 if database.SCHEMA == "public" else 815015
    worker = one(
        "SELECT count(*) AS n FROM pg_locks WHERE locktype='advisory' AND granted AND objid=:key",
        key=key,
    )["n"]
    gpu = None
    try:
        out = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,temperature.gpu,memory.used,memory.total",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=4,
            check=True,
        ).stdout.splitlines()[0]
        name, temperature, used, total = [x.strip() for x in out.split(",")]
        gpu = dict(name=name, temperature=int(temperature), used=int(used), total=int(total))
    except (OSError, subprocess.SubprocessError, ValueError, IndexError):
        pass
    disk = shutil.disk_usage(UPLOADS)
    model = rows(
        "SELECT model FROM jobs WHERE model IS NOT NULL ORDER BY finished DESC NULLS LAST LIMIT 1"
    )
    return dict(
        database=True,
        worker=bool(worker),
        gpu=gpu,
        disk_free=disk.free,
        disk_total=disk.total,
        model=model[0]["model"] if model else None,
    )


def bins(values, size=10):
    counts = [0] * size
    for v in values:
        counts[min(size - 1, int(v * size))] += 1
    return counts


@router.get("/analytics")
def analytics(video: UUID | None = None, start: date | None = None, end: date | None = None):
    where, bind = ["true"], {}
    if video:
        where.append("s.job_id=:video")
        bind["video"] = video
    if start:
        where.append("(v.created AT TIME ZONE 'UTC')::date>=:start")
        bind["start"] = start
    if end:
        where.append("(v.created AT TIME ZONE 'UTC')::date<=:end")
        bind["end"] = end
    clause = " AND ".join(where)
    sightings = rows(SELECT + "WHERE " + clause + " ORDER BY s.id", **bind)
    reads = rows(
        "SELECT p.sighting_id,p.frame,p.raw,p.ocr,p.detector FROM plate_reads p "
        "JOIN sightings s ON s.id=p.sighting_id JOIN videos v ON v.id=s.job_id WHERE " + clause,
        **bind,
    )
    grouped = defaultdict(list)
    for r in reads:
        grouped[r["sighting_id"]].append(r)
    reasons = Counter(
        vote(grouped[s["id"]])["reason"]
        for s in sightings
        if s["status"] != "confirmed" and not s["reviewed"]
    )
    days = defaultdict(Counter)
    videos = {}
    for s in sightings:
        days[s["created"].astimezone(timezone.utc).date().isoformat()][s["status"]] += 1
        row = videos.setdefault(
            str(s["job_id"]), dict(id=str(s["job_id"]), name=s["name"], counts=Counter(), reads=0)
        )
        row["counts"][s["status"]] += 1
        row["reads"] += s["reads"]
    for j in rows(
        "SELECT v.id,v.seconds,extract(epoch from j.finished-j.started)::float AS elapsed "
        "FROM videos v JOIN jobs j USING(id)"
    ):
        if str(j["id"]) in videos:
            videos[str(j["id"])].update(seconds=j["seconds"], elapsed=j["elapsed"])
    status = Counter(s["status"] for s in sightings)
    return dict(
        sightings=len(sightings),
        reads=len(reads),
        status={k: status[k] for k in ("confirmed", "uncertain", "unreadable")},
        reviewed=sum(s["reviewed"] for s in sightings),
        vehicles=len({s["vehicle_id"] for s in sightings if s["vehicle_id"]}),
        ocr_bins=bins(r["ocr"] for r in reads if r["raw"]),
        detector_bins=bins(r["detector"] for r in reads),
        days=[
            dict(day=d, **{k: c[k] for k in ("confirmed", "uncertain", "unreadable")})
            for d, c in sorted(days.items())
        ],
        failures=[dict(reason=r, count=n) for r, n in reasons.most_common()],
        videos=list(videos.values()),
    )


@router.get("/jobs/{jid}/tracks")
def tracks(jid: UUID):
    video = one(
        "SELECT v.id,v.name,v.width,v.height,v.fps,v.seconds,j.status FROM videos v JOIN jobs j USING(id) "
        "WHERE v.id=:id",
        id=jid,
    )
    found = rows(SELECT + "WHERE s.job_id=:id ORDER BY s.first_ms,s.track", id=jid)
    paths = {r["id"]: r["path"] for r in rows("SELECT id,path FROM sightings WHERE job_id=:id", id=jid)}
    reads = rows(
        "SELECT p.sighting_id,p.frame,p.raw,p.ocr,p.detector,p.box FROM plate_reads p "
        "JOIN sightings s ON s.id=p.sighting_id WHERE s.job_id=:id ORDER BY p.frame",
        id=jid,
    )
    grouped = defaultdict(list)
    for r in reads:
        grouped[r.pop("sighting_id")].append(r)
    for s in found:
        s["evidence"] = grouped[s["id"]]
        s["reason"] = vote(s["evidence"])["reason"]
        # Records made before paths were stored only have the frames that were read.
        s["full_path"] = bool(paths[s["id"]])
        s["path"] = paths[s["id"]] or [[r["frame"], *r["box"]] for r in s["evidence"]]
    return dict(video=video, tracks=found)


@router.get("/jobs/{jid}/original")
def original(jid: UUID):
    name = one("SELECT name FROM videos WHERE id=:id", id=jid)["name"]
    response = media(UPLOADS / str(jid))
    response.media_type = "video/x-msvideo" if name.lower().endswith(".avi") else "video/mp4"
    response.headers["content-type"] = response.media_type
    return response


@router.get("/jobs/{jid}/thumbnail")
def thumbnail(jid: UUID):
    one("SELECT id FROM videos WHERE id=:id", id=jid)
    target = OUTPUTS / "thumbs" / f"{jid}.jpg"
    if not target.is_file():
        cap = cv2.VideoCapture(str(UPLOADS / str(jid)))
        ok, img = cap.read()
        cap.release()
        if not ok:
            raise HTTPException(404, "Thumbnail unavailable")
        target.parent.mkdir(parents=True, exist_ok=True)
        h, w = img.shape[:2]
        cv2.imwrite(str(target), cv2.resize(img, (640, max(1, round(640 * h / w)))))
    return media(target)


def stills(jid, frames):
    """Decode the requested frames of an upload in one forward pass."""
    cap = cv2.VideoCapture(str(UPLOADS / str(jid)))
    try:
        wanted = sorted(set(frames))
        position = -1
        for frame in wanted:
            if frame - position > 90 or position < 0:
                cap.set(cv2.CAP_PROP_POS_FRAMES, frame)
                position = frame - 1
            while position < frame:
                if not cap.grab():
                    return
                position += 1
            ok, img = cap.retrieve()
            if ok:
                yield frame, img
    finally:
        cap.release()


def measure(img, box):
    """Interpretable crop measurements. Describes the pixels, not a probability of success."""
    height, width = img.shape[:2]
    x, y, u, v = box
    crop = img[max(0, y) : min(height, v), max(0, x) : min(width, u)]
    if crop.size == 0:
        return None
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    scaled = cv2.resize(
        gray, (max(1, round(gray.shape[1] * QUALITY_HEIGHT / gray.shape[0])), QUALITY_HEIGHT)
    )
    q = dict(
        width=int(u - x),
        height=int(v - y),
        sharpness=round(float(cv2.Laplacian(scaled, cv2.CV_64F).var()), 1),
        brightness=round(float(gray.mean()) / 255, 3),
        contrast=round(float(np.percentile(gray, 95) - np.percentile(gray, 5)) / 255, 3),
        edge_cut=bool(x <= 1 or y <= 1 or u >= width - 2 or v >= height - 2),
    )
    flags = []
    if q["height"] < 28:
        flags.append("Too few pixels")
    if q["sharpness"] < 120:
        flags.append("Blurred")
    if q["brightness"] < 0.25:
        flags.append("Dark")
    if q["brightness"] > 0.85:
        flags.append("Overexposed")
    if q["contrast"] < 0.3:
        flags.append("Low contrast")
    if q["edge_cut"]:
        flags.append("Cut by frame edge")
    q["flags"] = flags
    return q


@router.get("/sightings/{sid}/quality")
def quality(sid: int):
    job = one("SELECT job_id FROM sightings WHERE id=:id", id=sid)["job_id"]
    reads = rows("SELECT frame,box FROM plate_reads WHERE sighting_id=:id ORDER BY frame", id=sid)
    boxes = {r["frame"]: r["box"] for r in reads}
    out = []
    for frame, img in stills(job, boxes):
        q = measure(img, boxes[frame])
        if q:
            out.append(dict(frame=frame, **q))
    return out


@router.get("/jobs/{jid}/heatmap")
def heatmap(jid: UUID):
    """Normalised centres of every stored plate position in one recording."""
    data = tracks(jid)
    w, h = data["video"]["width"], data["video"]["height"]
    points = [
        [round((x + u) / 2 / w, 4), round((y + v) / 2 / h, 4), t["status"]]
        for t in data["tracks"]
        for _, x, y, u, v in t["path"]
    ]
    return dict(points=points, complete=all(t["full_path"] for t in data["tracks"]))


@router.get("/vehicles/{vid}")
def vehicle(vid: int):
    plate = one("SELECT plate FROM vehicles WHERE id=:id", id=vid)["plate"]
    sightings = rows(SELECT + "WHERE s.vehicle_id=:id ORDER BY v.created,s.first_ms", id=vid)
    reads = rows(
        "SELECT p.raw,p.ocr FROM plate_reads p JOIN sightings s ON s.id=p.sighting_id WHERE s.vehicle_id=:id",
        id=vid,
    )
    other = defaultdict(list)
    for r in reads:
        key = normalize(r["raw"])
        if key and key != plate:
            other[key].append(r["ocr"])
    history = rows(
        "SELECT e.* FROM review_events e JOIN sightings s ON s.id=e.sighting_id "
        "WHERE s.vehicle_id=:id OR e.after_text=:plate OR e.before_text=:plate ORDER BY e.id DESC",
        id=vid,
        plate=plate,
    )
    return dict(
        id=vid,
        plate=plate,
        sightings=sightings,
        reads=len(reads),
        conflicts=sorted(
            (
                dict(text=k, count=len(v), score=sum(v) / len(v), valid=bool(plausible(k)))
                for k, v in other.items()
            ),
            key=lambda x: -x["count"],
        )[:12],
        history=history,
    )


def gather(sightings, folder):
    """Write one folder of evidence per sighting and return its metadata."""
    records = []
    for s in sightings:
        job = one(
            "SELECT v.name,v.sha256,v.width,v.height,v.fps,v.seconds,v.created,j.model,j.finished "
            "FROM videos v JOIN jobs j USING(id) WHERE v.id=:id",
            id=s["job_id"],
        )
        target = folder / f"sighting-{s['id']}"
        target.mkdir()
        output = OUTPUTS / str(s["job_id"])
        for suffix, name in (("", "crop.jpg"), ("-frame", "frame.jpg")):
            source = output / f"{s['sample']}{suffix}.jpg"
            if source.is_file():
                shutil.copyfile(source, target / name)
        reads = rows(
            "SELECT frame,raw,ocr,detector,box FROM plate_reads WHERE sighting_id=:id ORDER BY frame",
            id=s["id"],
        )
        with (target / "reads.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.DictWriter(f, ["frame", "raw", "ocr", "detector", "box"])
            writer.writeheader()
            writer.writerows(reads)
        annotated = output / "annotated.mp4"
        if annotated.is_file():
            begin = max(0, s["first_ms"] / 1000 - 1)
            subprocess.run(
                [
                    "ffmpeg",
                    "-hide_banner",
                    "-loglevel",
                    "error",
                    "-y",
                    "-ss",
                    f"{begin:.2f}",
                    "-i",
                    str(annotated),
                    "-t",
                    f"{min(30, s['last_ms'] / 1000 + 1 - begin):.2f}",
                    "-c:v",
                    "libx264",
                    "-preset",
                    "veryfast",
                    "-crf",
                    "23",
                    "-an",
                    str(target / "clip.mp4"),
                ],
                check=False,
                timeout=120,
            )
        history = rows("SELECT * FROM review_events WHERE sighting_id=:id ORDER BY id", id=s["id"])
        records.append(
            dict(
                sighting=s["id"],
                track=s["track"],
                registration=s["plate"],
                status=s["status"],
                decided_by="manual review" if s["reviewed"] else "model",
                model_result=vote(reads),
                first_ms=s["first_ms"],
                last_ms=s["last_ms"],
                source=job,
                review_history=history,
                reads=len(reads),
            )
        )
    return records


def report(title, records):
    def e(x):
        return html.escape(str(x))

    parts = [
        "<!doctype html><meta charset=utf-8><title>",
        e(title),
        "</title>",
        "<style>body{font:14px Segoe UI,sans-serif;margin:32px;color:#14181d}img{max-width:100%}"
        "section{border-top:2px solid #14181d;margin-top:28px;padding-top:12px}"
        "td,th{border:1px solid #bbb;padding:4px 10px;text-align:left}table{border-collapse:collapse}"
        ".manual{background:#fff3c4;padding:8px}</style>",
        "<h1>",
        e(title),
        "</h1><p>Sensitive: contains registration and road footage. "
        "Matching registration text does not prove the same physical vehicle. OCR can be wrong.</p>",
    ]
    for r in records:
        folder = f"sighting-{r['sighting']}"
        parts += [
            "<section><h2>",
            e(r["registration"] or "No read"),
            " (",
            e(r["status"]),
            ")</h2>",
            "<p class=manual>This result was set by manual review.</p>"
            if r["decided_by"] != "model"
            else "",
            "<table>",
            "".join(
                f"<tr><th>{e(k)}<td>{e(v)}"
                for k, v in (
                    ("Recording", r["source"]["name"]),
                    ("Source SHA-256", r["source"]["sha256"]),
                    ("Offset", f"{r['first_ms'] / 1000:.2f} s to {r['last_ms'] / 1000:.2f} s"),
                    ("Model result", f"{r['model_result']['plate']} ({r['model_result']['status']})"),
                    ("Reason", r["model_result"]["reason"]),
                    ("Frame reads", r["reads"]),
                    ("Processed with", r["source"]["model"]),
                )
            ),
            "</table>",
            "".join(
                f"<p>Review by {e(h['reviewer'])}, {e(h['created'])}: {e(h['before_text'])} to "
                f"{e(h['after_text'])} ({e(h['after_status'])}). {e(h['reason'])}</p>"
                for h in r["review_history"]
            ),
            f"<p><img src='{folder}/crop.jpg' alt='Plate crop'></p>",
            f"<p><img src='{folder}/frame.jpg' alt='Full frame'></p>",
            f"<p><a href='{folder}/reads.csv'>Frame reads</a> · <a href='{folder}/clip.mp4'>Clip</a></p></section>",
        ]
    return "".join(parts)


def package(title, sightings, filename):
    if len(sightings) > 40:
        raise HTTPException(413, "Export at most 40 sightings at a time.")
    work = Path(tempfile.mkdtemp(prefix="number-plate-export-"))
    try:
        content = work / "content"
        content.mkdir()
        records = gather(sightings, content)
        (content / "report.html").write_text(report(title, records), encoding="utf-8")
        (content / "metadata.json").write_text(
            json.dumps(
                dict(title=title, exported=datetime.now(timezone.utc).isoformat(), records=records),
                indent=2,
                default=str,
            ),
            encoding="utf-8",
        )
        files = sorted(p for p in content.rglob("*") if p.is_file())
        (content / "SHA256SUMS.txt").write_text(
            "".join(
                f"{hashlib.sha256(p.read_bytes()).hexdigest()}  {p.relative_to(content).as_posix()}\n"
                for p in files
            ),
            encoding="utf-8",
        )
        archive = work / filename
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as z:
            for p in sorted(content.rglob("*")):
                if p.is_file():
                    z.write(p, p.relative_to(content).as_posix())
    except Exception:
        shutil.rmtree(work, ignore_errors=True)
        raise
    return FileResponse(
        archive,
        filename=filename,
        media_type="application/zip",
        headers={"Cache-Control": "private, no-store"},
        background=BackgroundTask(shutil.rmtree, work, ignore_errors=True),
    )


@router.get("/export/sightings")
def export_sightings(ids: str):
    try:
        wanted = sorted({int(x) for x in ids.split(",")})
    except ValueError as exc:
        raise HTTPException(422, "Sighting ids must be numbers") from exc
    found = rows(SELECT + "WHERE s.id = ANY(:ids) ORDER BY v.created,s.first_ms", ids=wanted)
    if not found:
        raise HTTPException(404, "Record not found")
    return package("Number Plate Reader evidence", found, "number-plate-evidence.zip")


@router.get("/export/vehicles/{vid}")
def export_vehicle(vid: int):
    plate = one("SELECT plate FROM vehicles WHERE id=:id", id=vid)["plate"]
    found = rows(SELECT + "WHERE s.vehicle_id=:id ORDER BY v.created,s.first_ms", id=vid)
    return package(f"Registration {plate}", found, f"number-plate-vehicle-{vid}.zip")


class Confirmation(BaseModel):
    confirm: str


@router.delete("/jobs/{jid}")
def delete(jid: UUID, body: Confirmation):
    """Permanently remove one recording, its records and its files. No automatic callers."""
    with db.begin() as c:
        job = (
            c.execute(
                text(
                    "SELECT j.status,v.name FROM jobs j JOIN videos v USING(id) WHERE j.id=:id FOR UPDATE OF j"
                ),
                dict(id=jid),
            )
            .mappings()
            .first()
        )
        if job is None:
            raise HTTPException(404, "Record not found")
        if job["status"] == "processing":
            raise HTTPException(409, "Wait for processing to finish before deleting.")
        if body.confirm != job["name"]:
            raise HTTPException(422, "Type the exact file name to delete this recording.")
        for query in (
            "DELETE FROM review_events WHERE job_id=:id",
            "DELETE FROM sightings WHERE job_id=:id",
            "DELETE FROM jobs WHERE id=:id",
            "DELETE FROM videos WHERE id=:id",
        ):
            c.execute(text(query), dict(id=jid))
        c.execute(
            text(
                "DELETE FROM vehicles v WHERE NOT EXISTS(SELECT 1 FROM sightings s WHERE s.vehicle_id=v.id)"
            )
        )
    (UPLOADS / str(jid)).unlink(missing_ok=True)
    (OUTPUTS / "thumbs" / f"{jid}.jpg").unlink(missing_ok=True)
    for suffix in ("", ".partial", ".previous"):
        shutil.rmtree(OUTPUTS / f"{jid}{suffix}", ignore_errors=True)
    return dict(deleted=str(jid))
