import hashlib
import logging
import subprocess
import threading
from contextlib import asynccontextmanager
from datetime import date
from pathlib import Path
from uuid import UUID, uuid4

import cv2
from fastapi import FastAPI, HTTPException, Request, Response, UploadFile
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from starlette.middleware.trustedhost import TrustedHostMiddleware

import dataset
import insights
from common import SELECT, media, one, plate_query, rows
from database import OUTPUTS, ROOT, UPLOADS, db, init
from insights import stills
from pipeline import probe
from recognition import candidates, plausible, support, vote
from security import CSP, HEADERS, Redact, authorised, password


@asynccontextmanager
async def lifespan(app):
    init()
    logging.getLogger("uvicorn.access").addFilter(Redact())
    yield
    db.dispose()


app = FastAPI(title="Number Plate Reader", lifespan=lifespan)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])
LIMIT = 500_000_000


@app.middleware("http")
async def local(request: Request, call_next):
    expected = password()
    if expected and not authorised(request.headers.get("authorization", ""), expected):
        return Response(
            "Password required",
            401,
            {"WWW-Authenticate": 'Basic realm="Number Plate Reader", charset="UTF-8"'},
        )
    if request.method in ("POST", "PUT", "DELETE"):
        origin = request.headers.get("origin")
        if origin and origin != str(request.base_url).rstrip("/"):
            return JSONResponse({"detail": "Use the local dashboard"}, 403)
    if request.method == "POST":
        size = request.headers.get("content-length", "")
        if not size.isdigit() or int(size) > LIMIT + 65536:
            return JSONResponse({"detail": "A known size up to 500 MB is required"}, 413)
    response = await call_next(request)
    response.headers.update(HEADERS)
    if not request.url.path.startswith(("/docs", "/redoc")):
        response.headers["Content-Security-Policy"] = CSP
    return response


@app.exception_handler(OperationalError)
def database_down(request: Request, exc: OperationalError):
    message = "The database is unavailable. Check that PostgreSQL is running, then try again."
    return JSONResponse({"detail": message}, 503)


@app.post("/api/videos", status_code=202)
def upload(file: UploadFile):
    name = Path(file.filename or "").name
    if Path(name).suffix.lower() not in {".mp4", ".avi"} or len(name) > 220:
        raise HTTPException(415, "Choose an MP4 or AVI file")
    jid = uuid4()
    path = UPLOADS / str(jid)
    size = 0
    sha = hashlib.sha256()
    try:
        with path.open("xb") as dest:
            while chunk := file.file.read(1024 * 1024):
                size += len(chunk)
                if size > LIMIT:
                    raise HTTPException(413, "Maximum file size is 500 MB")
                sha.update(chunk)
                dest.write(chunk)
        try:
            meta = probe(path)
        except (ValueError, KeyError, IndexError, ZeroDivisionError, subprocess.SubprocessError) as exc:
            raise HTTPException(
                422, "Unreadable or unsupported footage. Use MP4 or AVI up to 4K and 5 minutes."
            ) from exc
        with db.begin() as c:
            # Serialise identical uploads so one recording cannot count twice.
            c.execute(text("SELECT pg_advisory_xact_lock(hashtext(:sha))"), dict(sha=sha.hexdigest()))
            previous = c.scalar(
                text("SELECT name FROM videos WHERE sha256=:sha LIMIT 1"), dict(sha=sha.hexdigest())
            )
            if previous:
                raise HTTPException(
                    409, f"This recording was already uploaded as {previous}. Open it under Videos."
                )
            c.execute(
                text("""INSERT INTO videos(id,name,sha256,bytes,width,height,fps,seconds)
              VALUES (:id,:name,:sha,:size,:width,:height,:fps,:seconds)"""),
                dict(meta, id=jid, name=name, size=size, sha=sha.hexdigest()),
            )
            c.execute(text("INSERT INTO jobs(id) VALUES (:id)"), dict(id=jid))
    except Exception:
        path.unlink(missing_ok=True)
        raise
    return {"id": jid, "status": "queued"}


@app.get("/api/jobs")
def jobs():
    return rows("""SELECT v.*,j.status,j.progress,j.error,j.finished,j.model,j.revision,j.started,extract(epoch from j.finished-j.started)::float as elapsed,
      (SELECT count(*) FROM sightings s WHERE s.job_id=v.id) AS count
      FROM videos v JOIN jobs j USING(id) ORDER BY v.created DESC""")


@app.post("/api/jobs/{jid}/retry")
def retry(jid: UUID):
    with db.begin() as c:
        changed = c.scalar(
            text("""UPDATE jobs SET status='queued',progress=0,error=NULL
          WHERE id=:id AND status IN ('failed','held') RETURNING id"""),
            dict(id=jid),
        )
        if not changed:
            raise HTTPException(409, "Only failed or held jobs can be resumed")
    return {"id": jid}


@app.get("/api/vehicles")
def vehicles(q: str = ""):
    return rows(
        """SELECT v.id,v.plate,count(*) AS count,count(distinct s.job_id) AS videos,
        min(f.created) AS first,max(f.created) AS latest FROM vehicles v JOIN sightings s ON s.vehicle_id=v.id
        JOIN videos f ON f.id=s.job_id WHERE strpos(v.plate,:q)>0 GROUP BY v.id ORDER BY latest DESC""",
        q=plate_query(q),
    )


ORDERS = {
    "newest": "v.created DESC,s.first_ms,s.id",
    "oldest": "v.created,s.first_ms,s.id",
    "plate": "s.plate NULLS LAST,s.id",
    "score": "s.confidence DESC NULLS LAST,s.id",
    "weakest": "s.confidence NULLS FIRST,s.id",
}


@app.get("/api/sightings")
def sightings(
    response: Response,
    q: str = "",
    status: str = "",
    video: UUID | None = None,
    vehicle: int | None = None,
    day: date | None = None,
    start: date | None = None,
    end: date | None = None,
    min_score: float | None = None,
    pending: bool = False,
    sort: str = "newest",
    limit: int = 0,
    offset: int = 0,
):
    where, bind = ["true"], {}
    if q := plate_query(q):
        where.append("strpos(coalesce(s.plate,''),:q)>0")
        bind["q"] = q
    upload_day = "(v.created AT TIME ZONE 'UTC')::date"
    for key, condition, val in [
        ("video", "s.job_id=:video", video),
        ("vehicle", "s.vehicle_id=:vehicle", vehicle),
        ("status", "s.status=:status", status),
        ("day", upload_day + "=:day", day),
        ("start", upload_day + ">=:start", start),
        ("end", upload_day + "<=:end", end),
        ("min_score", "s.confidence>=:min_score", min_score),
    ]:
        if val is not None and val != "":
            where.append(condition)
            bind[key] = val
    if pending:
        where.append("NOT s.reviewed AND s.status<>'confirmed'")
    clause = " AND ".join(where)
    total = one(
        "SELECT count(*) AS n FROM sightings s JOIN videos v ON v.id=s.job_id WHERE " + clause, **bind
    )["n"]
    response.headers["X-Total-Count"] = str(total)
    sql = SELECT + "WHERE " + clause + " ORDER BY " + ORDERS.get(sort, ORDERS["newest"])
    if limit > 0:
        sql += " LIMIT :limit OFFSET :offset"
        bind.update(limit=min(limit, 500), offset=max(0, offset))
    return rows(sql, **bind)


@app.get("/api/sightings/{sid}")
def detail(sid: int):
    result = one(SELECT + "WHERE s.id=:id", id=sid)
    evidence = rows("SELECT * FROM plate_reads WHERE sighting_id=:id ORDER BY frame", id=sid)
    result["evidence"] = evidence
    result["detector_mean"] = sum(r["detector"] for r in evidence) / len(evidence) if evidence else None
    result["valid_format"] = bool(plausible(result["plate"] or ""))
    result["history"] = rows(
        "select * from review_events where sighting_id=:id order by id desc", id=sid
    )
    result["machine"] = vote(evidence)
    result["reason"] = result["machine"]["reason"]
    result["support"] = support(evidence, result["machine"]["plate"])
    result["candidates"] = candidates(evidence)
    result.pop("path", None)
    return result


@app.get("/api/jobs/{jid}/play")
def play(jid: UUID):
    one("SELECT id FROM jobs WHERE id=:id AND status='done'", id=jid)
    return media(OUTPUTS / str(jid) / "annotated.mp4")


@app.get("/api/sightings/{sid}/image")
def image(sid: int, frame: bool = False):
    r = one("SELECT sample,job_id FROM sightings WHERE id=:id", id=sid)
    return media(OUTPUTS / str(r["job_id"]) / (r["sample"] + ("-frame" if frame else "") + ".jpg"))


class Correction(BaseModel):
    plate: str = Field(max_length=20)
    reviewer: str = Field(min_length=1, max_length=60)
    reason: str = Field(min_length=3, max_length=300)
    version: int = Field(ge=0)
    unlink: bool = False


@app.post("/api/sightings/{sid}/review")
def review(sid: int, body: Correction):
    value = plate_query(body.plate)
    if not body.reviewer.strip() or len(body.reason.strip()) < 3:
        raise HTTPException(422, "Reviewer and reason required")
    if not body.unlink and not plausible(value):
        raise HTTPException(422, "Use a complete Indian registration, or unlink this sighting.")
    with db.begin() as c:
        old = (
            c.execute(
                text("""SELECT s.*,j.status AS state FROM sightings s JOIN jobs j ON j.id=s.job_id
            WHERE s.id=:id FOR UPDATE OF j,s"""),
                dict(id=sid),
            )
            .mappings()
            .first()
        )
        if old is None:
            raise HTTPException(404, "No such sighting")
        current = c.scalar(
            text("select coalesce(max(id),0) from review_events where sighting_id=:id"), dict(id=sid)
        )
        if current != body.version or old["state"] != "done":
            raise HTTPException(409, "Review changed. Reload and compare the latest decision.")
        vehicle = None
        if not body.unlink:
            vehicle = c.scalar(
                text("""INSERT INTO vehicles(plate) VALUES (:plate) ON CONFLICT (plate)
                DO UPDATE SET plate=excluded.plate RETURNING id"""),
                dict(plate=value),
            )
        new = dict(
            id=sid,
            video=old["job_id"],
            track=old["track"],
            before=old["plate"],
            prior=old["status"],
            plate=old["plate"] if body.unlink else value,
            status="uncertain" if body.unlink else "confirmed",
            vehicle=vehicle,
            reviewer=body.reviewer.strip(),
            reason=body.reason.strip(),
        )
        c.execute(
            text("""INSERT INTO review_events(sighting_id,job_id,track,before_text,after_text,before_status,after_status,reviewer,reason)
           VALUES(:id,:video,:track,:before,:plate,:prior,:status,:reviewer,:reason)"""),
            new,
        )
        c.execute(
            text("""UPDATE sightings SET plate=:plate,status=:status,vehicle_id=:vehicle,reviewed=true
                        WHERE id=:id"""),
            new,
        )
        c.execute(text("UPDATE jobs SET revision=revision+1 WHERE id=:video"), new)
    return detail(sid)


@app.post("/api/jobs/{jid}/hold")
def hold(jid: UUID):
    with db.begin() as c:
        if not c.scalar(
            text("""UPDATE jobs SET status='held',error=NULL
             WHERE id=:id AND status='queued' RETURNING id"""),
            dict(id=jid),
        ):
            raise HTTPException(409, "This job has already started.")
    return {"id": jid}


CROPS = threading.Lock()


def crops(sid, jid):
    """All read crops of one sighting, decoded in a single pass and kept with the job's outputs."""
    folder = OUTPUTS / str(jid) / "crops"
    with CROPS:
        boxes = {
            r["frame"]: r["box"]
            for r in rows("SELECT frame,box FROM plate_reads WHERE sighting_id=:id", id=sid)
        }
        missing = [f for f in boxes if not (folder / f"{sid}-{f}.jpg").exists()]
        folder.mkdir(parents=True, exist_ok=True)
        for f, img in stills(jid, missing):
            x, y, u, v = boxes[f]
            pad = max(4, (v - y) // 4)
            cut = img[max(0, y - pad) : v + pad, max(0, x - pad) : u + pad]
            (folder / f"{sid}-{f}.jpg").write_bytes(cv2.imencode(".jpg", cut)[1].tobytes())
    return folder


@app.get("/api/sightings/{sid}/frames/{frame}")
def still(sid: int, frame: int, crop: bool = False):
    from fastapi.responses import Response

    row = one(
        """SELECT s.job_id,r.box FROM sightings s JOIN plate_reads r ON r.sighting_id=s.id
        WHERE s.id=:id AND r.frame=:frame""",
        id=sid,
        frame=frame,
    )
    if crop:
        path = crops(sid, row["job_id"]) / f"{sid}-{frame}.jpg"
        if not path.exists():
            raise HTTPException(404, "Original frame unavailable")
        return FileResponse(path, media_type="image/jpeg")
    cap = cv2.VideoCapture(str(UPLOADS / str(row["job_id"])))
    try:
        cap.set(cv2.CAP_PROP_POS_FRAMES, frame)
        ok, img = cap.read()
        if not ok:
            raise HTTPException(404, "Original frame unavailable")
        x, y, u, v = row["box"]
        cv2.rectangle(img, (x, y), (u, v), (95, 252, 186), max(2, img.shape[1] // 800))
        return Response(
            cv2.imencode(".jpg", img)[1].tobytes(),
            media_type="image/jpeg",
            headers={"Cache-Control": "private, no-store"},
        )
    finally:
        cap.release()


@app.get("/api/evaluation")
def research():
    import json

    return json.loads((ROOT / "evaluation.json").read_text(encoding="utf8"))


@app.get("/api/summary")
def summary():
    return one("""SELECT count(*) AS sightings, count(*) FILTER(WHERE status='confirmed') AS confirmed,
       count(*) FILTER(WHERE status='unreadable') AS unreadable,count(*) FILTER(WHERE status='uncertain') AS uncertain,
       count(DISTINCT vehicle_id) AS vehicles,count(*) FILTER(WHERE reviewed) AS reviewed,
       (SELECT count(*) FROM videos) AS videos,(SELECT count(*) FROM plate_reads) AS reads FROM sightings""")


app.include_router(insights.router)
app.include_router(dataset.router)

if (ROOT / "frontend/dist/index.html").exists():
    app.mount("/", StaticFiles(directory=ROOT / "frontend/dist", html=True), name="dashboard")
