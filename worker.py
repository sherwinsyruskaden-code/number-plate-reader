import logging
import os
import shutil
import time

from sqlalchemy import text
from sqlalchemy.exc import OperationalError

from database import OUTPUTS, SCHEMA, UPLOADS, db, init, save
from pipeline import process
from vision import Engine


def run(once=False):
    """Serve the queue, reconnecting if PostgreSQL restarts underneath us."""
    while True:
        try:
            return serve(once)
        except OperationalError:
            if once:
                raise
            logging.exception("Database unavailable. Retrying in 5 seconds")
            db.dispose()
            time.sleep(5)


def serve(once):
    init()
    with db.connect() as lock:
        lock.detach()  # Always close this session and release its advisory lock on exit.
        if not lock.scalar(
            text("SELECT pg_try_advisory_lock(:key)"), {"key": 815014 if SCHEMA == "public" else 815015}
        ):
            raise RuntimeError("A worker is already active")
        lock.commit()
        engine = None
        with db.begin() as c:
            c.execute(text("UPDATE jobs SET status='queued',progress=0 WHERE status='processing'"))
        print("Worker ready", flush=True)
        while True:
            with db.begin() as c:
                job = (
                    c.execute(
                        text("""SELECT j.id,v.fps FROM jobs j JOIN videos v USING(id)
                    WHERE status='queued' ORDER BY v.created FOR UPDATE OF j SKIP LOCKED LIMIT 1""")
                    )
                    .mappings()
                    .first()
                )
                if job:
                    jid = job["id"]
                    c.execute(
                        text(
                            "UPDATE jobs SET status='processing',started=now(),finished=NULL WHERE id=:id"
                        ),
                        dict(id=jid),
                    )
            if not job:
                if once:
                    return
                time.sleep(0.6)
                continue

            def progress(p):
                with db.begin() as c:
                    c.execute(text("UPDATE jobs SET progress=:p WHERE id=:id"), dict(id=jid, p=p))

            try:
                if engine is None:
                    engine = Engine(os.getenv("PLATEREADER_WEIGHTS"))
                # Build media aside so a failed run leaves earlier results intact.
                staging = OUTPUTS / f"{jid}.partial"
                tracks = process(UPLOADS / str(jid), staging, engine, progress)
                final = OUTPUTS / str(jid)
                backup = OUTPUTS / f"{jid}.previous"
                if backup.exists() and not final.exists():
                    backup.rename(final)
                if final.exists():
                    if backup.exists():
                        shutil.rmtree(backup)
                    final.rename(backup)
                try:
                    staging.rename(final)
                    with db.begin() as c:
                        save(c, job, tracks, engine.name)
                except Exception:
                    if final.exists():
                        final.rename(staging)
                    if backup.exists():
                        backup.rename(final)
                    raise
                shutil.rmtree(backup, ignore_errors=True)
                print(jid, len(tracks), "sightings", flush=True)
            except OperationalError:
                raise  # run() reconnects and serve() queues the job again.
            except Exception as e:
                logging.exception("Processing failed")
                with db.begin() as c:
                    c.execute(
                        text("UPDATE jobs SET status='failed',finished=now(),error=:err WHERE id=:id"),
                        dict(
                            id=jid,
                            err=(
                                str(e)
                                if isinstance(e, ValueError)
                                else "Processing failed ("
                                + type(e).__name__
                                + "). Check the worker log and retry."
                            )[:400],
                        ),
                    )


if __name__ == "__main__":
    run(os.getenv("PLATEREADER_DRAIN") == "1")
