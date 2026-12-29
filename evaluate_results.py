"""Score stored sightings against a private, hand-checked plate list.

data/eval/ground_truth.csv: video,plate,certainty (certain | ambiguous).
An ambiguous plate is a regular expression; it is neither rewarded nor penalised.
"""

import csv
import re

from sqlalchemy import text

from database import ROOT, db
from recognition import plausible, vote


def main():
    truth = list(csv.DictReader(open(ROOT / "data/eval/ground_truth.csv", encoding="utf-8")))
    with db.connect() as c:
        rows = []
        for r in c.execute(
            text("""SELECT v.name,s.id,s.plate,s.status,s.reviewed
            FROM sightings s JOIN videos v ON v.id=s.job_id""")
        ).mappings():
            r = dict(r)
            if r["reviewed"]:  # score what the model said, not the manual correction
                reads = c.execute(
                    text("SELECT frame,raw,ocr,detector FROM plate_reads WHERE sighting_id=:id"), r
                ).mappings()
                r.update(vote([dict(x) for x in reads]))
            rows.append(r)
    totals = dict.fromkeys(["plates", "confirmed", "exact", "sightings", "false", "junk"], 0)
    for video in sorted({t["video"] for t in truth}):
        mine = [r for r in rows if r["name"].rsplit(".", 1)[0] == video]
        certain = {t["plate"] for t in truth if t["video"] == video and t["certainty"] == "certain"}
        unsure = [t["plate"] for t in truth if t["video"] == video and t["certainty"] != "certain"]
        confirmed = [r["plate"] for r in mine if r["status"] == "confirmed"]
        row = dict(
            plates=len(certain),
            confirmed=len(certain & set(confirmed)),
            exact=len(certain & {r["plate"] for r in mine}),
            sightings=len(mine),
            false=sum(
                p not in certain and not any(re.fullmatch(u, p) for u in unsure) for p in confirmed
            ),
            junk=sum(r["status"] == "uncertain" and not plausible(r["plate"] or "") for r in mine),
        )
        totals = {k: totals[k] + row[k] for k in totals}
        print(video, row)
    print("TOTAL", totals)


if __name__ == "__main__":
    main()
