"""Fill the empty position path of older sightings. Changes no other column.

A fresh detection pass is matched to each stored sighting by the frames that were read;
anything that does not match exactly is left empty.
"""

from sqlalchemy import text

import pipeline
from database import UPLOADS, db, init, packed
from vision import Engine


class Detector:
    """Positions only: reading text again is unnecessary."""

    def __init__(self, engine):
        self.detect = engine.detect

    def read(self, crop, enhance=False):
        return "", 0.0


def overlap(a, b):
    """Intersection over union of two [x1,y1,x2,y2] boxes."""
    w = max(0, min(a[2], b[2]) - max(a[0], b[0]))
    h = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    union = (a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - w * h
    return w * h / union if union else 0


def main():
    init()
    engine = Detector(Engine())
    pipeline.merge = lambda tracks, fps: tracks
    with db.connect() as c:
        jobs = (
            c.execute(
                text("""SELECT v.id,v.name,v.fps,v.seconds FROM videos v JOIN jobs j USING(id)
              WHERE j.status='done' AND EXISTS(SELECT 1 FROM sightings s WHERE s.job_id=v.id AND s.path IS NULL)""")
            )
            .mappings()
            .all()
        )
    for job in jobs:
        path = UPLOADS / str(job["id"])
        meta = pipeline.probe(path)
        found = pipeline.analyse(
            path, engine, meta["fps"], int(meta["seconds"] * meta["fps"]), lambda p: None
        )
        tracks = {t["track"]: t for t in found[0]}
        with db.begin() as c:
            stored = (
                c.execute(
                    text("""SELECT s.id,s.track,array_agg(r.frame ORDER BY r.frame) AS frames,
                  json_agg(r.box ORDER BY r.frame) AS boxes FROM sightings s
                  JOIN plate_reads r ON r.sighting_id=s.id WHERE s.job_id=:id AND s.path IS NULL GROUP BY s.id"""),
                    dict(id=job["id"]),
                )
                .mappings()
                .all()
            )
            filled = 0
            for s in stored:
                # Several plates share a frame, so a track belongs only if its box is the one that was read.
                # A joined sighting spans more than one raw track.
                reads = dict(zip(s["frames"], s["boxes"]))
                parts = [
                    t
                    for t in tracks.values()
                    if any(
                        f in t["path"] and overlap(t["path"][f], box) > 0.8 for f, box in reads.items()
                    )
                ]
                full = {f: box for t in parts for f, box in t["path"].items()}
                full.update({f: box for f, box in reads.items() if f in full})
                if not all(
                    f in full and any(f in t["path"] and overlap(t["path"][f], box) > 0.8 for t in parts)
                    for f, box in reads.items()
                ):
                    continue
                c.execute(
                    text("UPDATE sightings SET path=:p WHERE id=:id AND path IS NULL"),
                    dict(p=packed({"path": full}), id=s["id"]),
                )
                filled += 1
        print(job["name"], f"{filled} of {len(stored)} sightings filled", flush=True)


if __name__ == "__main__":
    main()
