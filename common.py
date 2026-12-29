"""Query and media helpers shared by the API modules."""

from fastapi import HTTPException
from fastapi.responses import FileResponse
from sqlalchemy import text

from database import db

SELECT = """SELECT s.id,s.job_id,s.vehicle_id,s.track,s.plate,s.status,s.confidence,s.agree,s.first_ms,
 s.last_ms,s.sample,s.reviewed,v.name,v.created,v.fps,
 (SELECT count(*) FROM plate_reads p WHERE p.sighting_id=s.id) AS reads
 FROM sightings s JOIN videos v ON v.id=s.job_id """


def rows(sql, **values):
    with db.connect() as c:
        return [dict(r) for r in c.execute(text(sql), values).mappings()]


def one(sql, **values):
    data = rows(sql, **values)
    if not data:
        raise HTTPException(404, "Record not found")
    return data[0]


def media(path):
    if not path.is_file():
        raise HTTPException(404, "Media unavailable")
    return FileResponse(path, headers={"Cache-Control": "private, no-store"})


def plate_query(q):
    return "".join(c for c in q.upper() if c.isalnum())
