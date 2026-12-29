"""Generate a public-safe aggregate snapshot without changing the live library."""

import csv
import json
import re
import subprocess
import time
from pathlib import Path

from benchmark import summarise
from pipeline import analyse, probe
from vision import Engine


def generate():
    root = Path(".local")
    truth = list(csv.DictReader(open("data/eval/ground_truth.csv", encoding="utf8")))
    paired = json.loads((root / "paired.json").read_text())
    paired["Motion bridge"] = {}
    timing = []
    engine = Engine()
    for name in sorted({r["video"] for r in truth}):
        path = Path("data/videos/india") / (name + ".mp4")
        meta = probe(path)
        start = time.perf_counter()
        stats = []

        def monitor(progress):
            if not stats or progress - stats[-1][0] > 0.1:
                usage = subprocess.check_output(
                    [
                        "nvidia-smi",
                        "--query-gpu=temperature.gpu,memory.used",
                        "--format=csv,noheader,nounits",
                    ],
                    text=True,
                )
                stats.append([progress, *map(int, usage.splitlines()[0].split(","))])

        tracks, frames = analyse(
            path, engine, meta["fps"], round(meta["seconds"] * meta["fps"]), monitor
        )
        elapsed = round(time.perf_counter() - start, 2)
        paired["Motion bridge"][name] = {str(t["track"]): t["reads"] for t in tracks}
        result = dict(
            video=name,
            frames=frames,
            tracks=len(tracks),
            seconds=elapsed,
            fps=round(frames / elapsed, 2),
            vram=max(s[2] for s in stats),
            temperature=max(s[1] for s in stats),
        )
        timing.append(result)
        print(result, flush=True)
        (root / "motion.json").write_text(json.dumps(paired["Motion bridge"]))
    detectors = json.loads((root / "external.json").read_text())
    for line in (root / "upgrade-det.log").read_text().splitlines():
        m = re.match(
            r"(\S+)\s+(.+?)\s+images=\s*(\d+) plates=\s*(\d+) AP50=([.\d]+) precision@0.35=([.\d]+) recall@0.35=([.\d]+)",
            line,
        )
        if m:
            d, model, n, b, a, p, r = m.groups()
            detectors.append(
                dict(
                    dataset=d,
                    model=model,
                    images=int(n),
                    boxes=int(b),
                    ap=float(a),
                    precision=float(p),
                    recall=float(r),
                )
            )
    assert len(detectors) == 9
    out = dict(detectors=detectors, ocr=summarise(paired, truth), runs=timing, engine=engine.name)
    (root / "evaluation.json").write_text(json.dumps(out, indent=2))
    print(out["ocr"][-3:])


if __name__ == "__main__":
    generate()
