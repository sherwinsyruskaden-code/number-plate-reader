"""Conservative voting. Preserve raw evidence independently of the decision."""

import re
from collections import defaultdict

PLATE = re.compile(r"(?:[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})")
DIGIT = str.maketrans("OIBS", "0185")


def normalize(raw):
    text = re.sub("[^A-Z0-9]", "", raw.upper())
    if text.startswith("IND") and PLATE.fullmatch(text[3:]):
        text = text[3:]
    if PLATE.fullmatch(text):
        return text
    if text[2:4] == "BH":
        candidate = text[:2].translate(DIGIT) + "BH" + text[4:8].translate(DIGIT) + text[8:]
    else:
        candidate = text[:2] + text[2:3].translate(DIGIT) + text[3:-4] + text[-4:].translate(DIGIT)
    return candidate if PLATE.fullmatch(candidate) else text


REGIONS = set(
    "AN AP AR AS BR CG CH DD DL DN GA GJ HP HR JH JK KA KL LA LD MH ML MN MP MZ NL OD OR PB PY RJ SK TN TR TS TG UK UP UA WB".split()
)


def plausible(text):
    return PLATE.fullmatch(text) and (text[:2] in REGIONS or text[:2].isdigit())


def registration_like(text):
    """Enough of a number to be worth showing. Excludes signs and logos."""
    return len(text) >= 5 and sum(c.isdigit() for c in text) >= 2


def vote(reads):
    groups = defaultdict(dict)
    for r in reads:
        key = normalize(r["raw"])
        if registration_like(key):
            groups[key][r["frame"]] = r["ocr"]
    if not groups:
        return dict(
            plate=None,
            status="unreadable",
            confidence=None,
            agree=0,
            reason="No read looks like a registration number.",
            checks=[],
        )

    def weight(k):
        return sum(groups[k].values())

    valid = [k for k in groups if plausible(k)]
    winner = max(valid or groups, key=weight)
    count = len(groups[winner])
    score = weight(winner) / count
    conflict = any(k != winner and weight(k) >= 0.45 * weight(winner) for k in valid)
    strong = {
        r["frame"]
        for r in reads
        if normalize(r["raw"]) == winner and r.get("detector", 1) >= 0.35 and r["ocr"] >= 0.75
    }
    checks = [
        (bool(valid), "Text does not match an Indian registration format."),
        (count >= 3, "Fewer than 3 frames agree."),
        (score >= 0.8, "Mean OCR score is below 80%."),
        (len(strong) >= 3, "Fewer than three reads have both detector and OCR support."),
        (not conflict, "Another valid reading competes with this one."),
        (count * 2 >= sum(len(g) for g in groups.values()), "Most frames read something else."),
    ]
    failed = next((why for ok, why in checks if not ok), None)
    return dict(
        plate=winner,
        status="uncertain" if failed else "confirmed",
        confidence=score,
        agree=count,
        reason=failed or f"{count} frames agree on a valid Indian format.",
        checks=[dict(passed=bool(ok), rule=why) for ok, why in checks],
    )


def candidates(reads):
    """Every distinct reading of one track, so rejected alternatives stay visible."""
    groups = defaultdict(dict)
    for r in reads:
        key = normalize(r["raw"])
        if key:
            groups[key][r["frame"]] = r["ocr"]
    return sorted(
        (
            dict(
                text=k,
                frames=len(v),
                score=sum(v.values()) / len(v),
                valid=bool(plausible(k)),
                weight=sum(v.values()),
            )
            for k, v in groups.items()
        ),
        key=lambda c: -c["weight"],
    )


def support(reads, plate):
    """Descriptive positional agreement, never a synthetic confirmed string."""
    if not plate:
        return []
    same = [normalize(r["raw"]) for r in reads if len(normalize(r["raw"])) == len(plate)]
    return [sum(s[i] == ch for s in same) / len(same) for i, ch in enumerate(plate)] if same else []


def overlap(a, b):
    x, y, w, h = a
    i, j, k, bottom = b
    inter = max(0, min(w, k) - max(x, i)) * max(0, min(h, bottom) - max(y, j))
    return inter / max(1, (w - x) * (h - y) + (k - i) * (bottom - j) - inter)


def proximity(a, b):
    w, h = a[2] - a[0], a[3] - a[1]
    if not (0.54 < (b[2] - b[0]) / w < 1.85 and 0.5 < (b[3] - b[1]) / h < 2):
        return 0
    dx = abs(a[0] + a[2] - b[0] - b[2]) / (2 * w)
    dy = abs(a[1] + a[3] - b[1] - b[3]) / (2 * h)
    return 0.34 - 0.09 * dx - 0.18 * dy if dx < 1.42 and dy < 0.75 else 0


def assign(tracks, boxes, frame, gap):
    """One-to-one association with a short constant-velocity prediction."""
    pairs = []
    for t in tracks:
        if frame - t["end"] > gap:
            continue
        pred = [p + v * (frame - t["end"]) for p, v in zip(t["box"], t["velocity"])]
        for i, (_, box) in enumerate(boxes):
            s = max(overlap(t["box"], box), overlap(pred, box))
            if frame - t["end"] <= max(1, gap // 2):
                s = max(s, proximity(pred, box))
            if s > 0.18:
                pairs.append((boxes[i][0] >= 0.35, s, t["track"], i, t))
    chosen = {}
    used = set()
    for _, _, n, i, t in sorted(pairs, reverse=True):
        if i not in chosen and n not in used:
            chosen[i] = t
            used.add(n)
    for i, (score, b) in enumerate(boxes):
        t = chosen.get(i)
        if score < 0.35 and (t is None or frame - t.get("strong", t["start"]) > gap):
            continue
        if t is None:
            t = dict(
                start=frame,
                end=frame,
                box=b,
                velocity=[0] * 4,
                track=len(tracks) + 1,
                reads=[],
                quality=-1,
            )
            tracks.append(t)
        t["velocity"] = [(x - y) / max(1, frame - t["end"]) for x, y in zip(b, t["box"])]
        if score >= 0.35:
            t["strong"] = frame
        t.update(end=frame, box=b)
        yield t, score, b


def merge(tracks, fps):
    """One sighting per pass: join fragments that read the same registration moments apart."""
    out = []
    last = {}
    for t in tracks:
        t.update(vote(t["reads"]))
        key = t["plate"]
        prev = last.get(key)
        if prev and t["start"] - prev["end"] <= 2 * fps:
            frames = {r["frame"]: r for r in prev["reads"]}
            for r in t["reads"]:
                if r["frame"] not in frames or frames[r["frame"]]["ocr"] < r["ocr"]:
                    frames[r["frame"]] = r
            reads = sorted(frames.values(), key=lambda r: r["frame"])
            result = vote(reads)
            sure = "confirmed" in (prev["status"], t["status"])
            # Never let a noisy fragment undo a confirmation.
            if result["plate"] == key and (result["status"] == "confirmed" or not sure):
                prev.update(result, reads=reads, end=max(prev["end"], t["end"]))
                prev.setdefault("path", {}).update(t.get("path", {}))
                prev["quality"] = max(prev["quality"], t["quality"])
                continue
        if key and plausible(key) and not (prev and prev["status"] == "confirmed" != t["status"]):
            last[key] = t
        out.append(t)
    return out
