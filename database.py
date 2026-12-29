import json
import os
from pathlib import Path

from sqlalchemy import URL, create_engine, text

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
UPLOADS = DATA / "uploads"
OUTPUTS = DATA / "outputs"
password = next(
    line.partition("=")[2]
    for line in (ROOT / ".env").read_text().splitlines()
    if line.startswith("POSTGRES_PASSWORD=")
)
db = create_engine(
    URL.create(
        "postgresql+psycopg",
        username="platereader",
        password=password,
        host="127.0.0.1",
        port=5432,
        database="platereader",
    ),
    pool_pre_ping=True,
)
SCHEMA = os.environ.get("PLATEREADER_SCHEMA", "public")
if SCHEMA not in {"public", "platereader_test"}:
    raise ValueError("Invalid schema")
if SCHEMA != "public":
    UPLOADS = ROOT / ".local" / "test-data" / "uploads"
    OUTPUTS = ROOT / ".local" / "test-data" / "outputs"
    from sqlalchemy import event

    @event.listens_for(db, "connect")
    def test_schema(conn, record):
        with conn.cursor() as c:
            c.execute("CREATE SCHEMA IF NOT EXISTS platereader_test")
            c.execute("SET search_path TO platereader_test")
        conn.commit()


def init():
    (ROOT / ".local").mkdir(exist_ok=True)
    UPLOADS.mkdir(parents=True, exist_ok=True)
    OUTPUTS.mkdir(parents=True, exist_ok=True)
    with db.begin() as c:
        c.execute(text("SELECT pg_advisory_xact_lock(815013)"))
        for query in (ROOT / "schema.sql").read_text().split(";"):
            if query.strip():
                c.execute(text(query))
        if c.scalar(
            text(
                "INSERT INTO schema_history(version) VALUES(3) ON CONFLICT DO NOTHING RETURNING version"
            )
        ):
            c.execute(text("ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_status_check"))
            c.execute(
                text(
                    "ALTER TABLE jobs ADD CONSTRAINT jobs_status_check CHECK(status IN ('queued','held','processing','done','failed'))"
                )
            )


def packed(t):
    """Every detected position of a track as [frame, x1, y1, x2, y2]."""
    path = t.get("path")
    return (
        json.dumps([[int(f), *(int(v) for v in box)] for f, box in sorted(path.items())])
        if path
        else None
    )


def save(c, job, tracks, model):
    jid = job["id"]
    # Replacing, not appending, makes a retry or reprocess safe to repeat.
    c.execute(text("DELETE FROM sightings WHERE job_id=:id"), dict(id=jid))
    for t in tracks:
        vehicle = None
        if t["status"] == "confirmed":
            vehicle = c.scalar(
                text("""INSERT INTO vehicles(plate) VALUES (:plate)
                ON CONFLICT(plate) DO UPDATE SET plate=excluded.plate RETURNING id"""),
                {"plate": t["plate"]},
            )
        sid = c.scalar(
            text("""INSERT INTO sightings(job_id,vehicle_id,track,plate,status,confidence,agree,first_ms,last_ms,sample,path)
            VALUES (:jid,:vehicle,:track,:plate,:status,:confidence,:agree,:first,:last,:sample,:path) RETURNING id"""),
            dict(
                t,
                path=packed(t),
                jid=jid,
                vehicle=vehicle,
                first=round(t["start"] * 1000 / job["fps"]),
                last=round(t["end"] * 1000 / job["fps"]),
            ),
        )
        if t["reads"]:
            c.execute(
                text("""INSERT INTO plate_reads(sighting_id,frame,raw,ocr,detector,box,glyphs)
              VALUES (:sid,:frame,:raw,:ocr,:detector,:box,:glyphs)"""),
                [dict(r, sid=sid, glyphs=r.get("glyphs")) for r in t["reads"]],
            )
    c.execute(
        text(
            "DELETE FROM vehicles v WHERE NOT EXISTS(SELECT 1 FROM sightings s WHERE s.vehicle_id=v.id)"
        )
    )
    c.execute(
        text("UPDATE jobs SET status='done',progress=1, model=:model,finished=now() WHERE id=:id"),
        dict(id=jid, model=model),
    )
