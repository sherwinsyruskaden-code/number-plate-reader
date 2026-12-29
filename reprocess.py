"""Queue finished videos again after a model or rule change. The worker replaces their results."""

from sqlalchemy import text

from database import db

if __name__ == "__main__":
    with db.begin() as c:
        queued = c.execute(
            text(
                "UPDATE jobs SET status='queued',progress=0,error=NULL WHERE status='done' AND NOT EXISTS (SELECT 1 FROM sightings WHERE job_id=jobs.id AND reviewed) RETURNING id"
            )
        ).all()
    print(f"Queued {len(queued)} video(s) for reprocessing.")
