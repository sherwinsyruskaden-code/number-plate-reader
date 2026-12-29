import os

os.environ["PLATEREADER_SCHEMA"] = "platereader_test"
import hashlib
import io
import json
import zipfile
from pathlib import Path
from uuid import uuid4

import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.exc import OperationalError

import api
import database
from api import app
from database import SCHEMA, UPLOADS, db, save
from pipeline import boxes_at, process
from recognition import assign, merge, normalize, vote
from security import Redact
from worker import run


@pytest.mark.parametrize(
    "raw,expected",
    [
        ("KA 01 ab-1234", "KA01AB1234"),
        ("22BH1234A", "22BH1234A"),
        ("IND DL3CA1234", "DL3CA1234"),
        ("MH02AB1O24", "MH02AB1024"),
    ],
)
def test_normalization(raw, expected):
    assert normalize(raw) == expected


def evidence(seq):
    return [dict(raw=s, frame=i, ocr=0.93) for i, s in enumerate(seq)]


def test_votes():
    a = "MH02AB1234"
    assert vote(evidence([a] * 3))["status"] == "confirmed"
    assert vote(evidence([a] * 2))["status"] == "uncertain"
    assert vote(evidence([a] * 3 + ["MH02AB1235"] * 2))["status"] == "uncertain"
    assert vote(evidence([""] * 3))["status"] == "unreadable"
    assert vote(evidence(["ZZ01XX9999"] * 6))["status"] == "uncertain"
    assert vote([dict(raw=a, frame=1, ocr=0.99)] * 4)["status"] == "uncertain"
    assert vote([dict(raw=a, frame=i, ocr=0.45) for i in range(5)])["status"] == "uncertain"


def test_weak_detections():
    from recognition import support

    tracks = []
    box = [10, 20, 100, 50]
    assert not list(assign(tracks, [(0.24, box)], 0, 3))
    list(assign(tracks, [(0.8, box)], 1, 3))
    assert list(assign(tracks, [(0.24, box)], 2, 3))
    assert not list(assign(tracks, [(0.24, box)], 5, 3))
    reads = evidence(["MH02AB1234"] * 3)
    reads[0]["detector"] = 0.22
    assert vote(reads)["status"] == "uncertain"
    reads[0]["raw"] = "MH02AB1235"
    assert support(reads, "MH02AB1234")[-1] == pytest.approx(2 / 3)


def test_fast_motion():
    tracks = []
    for f in range(4):
        list(assign(tracks, [(0.9, [90 * f, 10, 90 * f + 82, 45]), (0.92, [600, 10, 700, 46])], f, 4))
    assert len(tracks) == 2
    list(assign(tracks, [(0.9, [600, 10, 700, 46])], 22, 4))
    assert len(tracks) == 3


def test_duplicate_overlapping_tracks():
    def track(start, end):
        return dict(
            start=start,
            end=end,
            quality=1,
            sample="1",
            reads=[dict(raw="TN05AC1234", frame=i, ocr=0.94) for i in range(start, end + 1)],
        )

    results = merge([track(0, 30), track(12, 16), track(45, 50), track(150, 155)], 25)
    assert len(results) == 2 and results[0]["end"] == 50 and results[0]["agree"] == 37


def test_signs_and_logos_are_unreadable():
    result = vote(evidence(["COMPACT", "STORE", "S", "012"]))
    assert result["status"] == "unreadable" and result["plate"] is None


def test_decision_reasons():
    a = "MH02AB1234"
    assert "agree on" in vote(evidence([a] * 3))["reason"]
    assert vote(evidence([a] * 2))["reason"] == "Fewer than 3 frames agree."
    assert "format" in vote(evidence(["ZZ01XX9999"] * 4))["reason"]
    assert "competes" in vote(evidence([a] * 3 + ["MH02AB1235"] * 2))["reason"]


def test_boxes_are_interpolated_between_samples():
    track = {"path": {0: [0, 0, 10, 10], 4: [40, 0, 50, 10]}}
    assert boxes_at(track, 2, reach=5) == [20, 0, 30, 10]
    assert boxes_at(track, 5, reach=5) is None
    assert boxes_at(track, 2, reach=3) is None


def clip(path, colour, seconds=2):
    import subprocess

    subprocess.run(
        ["ffmpeg", "-loglevel", "error", "-y", "-f", "lavfi", "-i"]
        + [f"color={colour}:size=640x360:rate=18:duration={seconds}"]
        + ["-c:v", "libx264", "-pix_fmt", "yuv420p", str(path)],
        check=True,
    )
    return path


class FakeEngine:
    name = "fake"

    def detect(self, img):
        return [(0.9, [200, 150, 360, 190])]

    def read(self, crop, enhance=False):
        return "MH02AB1234", 0.95


def test_pipeline_writes_one_voted_sighting_and_media(tmp_path):
    progress = []
    tracks = process(clip(tmp_path / "in.mp4", "gray"), tmp_path / "out", FakeEngine(), progress.append)
    assert [(t["plate"], t["status"]) for t in tracks] == [("MH02AB1234", "confirmed")]
    for name in ["annotated.mp4", "1.jpg", "1-frame.jpg"]:
        assert (tmp_path / "out" / name).stat().st_size > 0
    assert progress == sorted(progress)


@pytest.fixture(scope="module")
def client():
    assert SCHEMA == "platereader_test"
    with TestClient(app) as c:
        with db.begin() as conn:
            assert conn.scalar(text("select current_schema()")) == "platereader_test"
            conn.execute(
                text(
                    "truncate platereader_test.plate_reads,platereader_test.sightings,platereader_test.vehicles,platereader_test.jobs,platereader_test.videos"
                )
            )
        yield c


def test_rejects_invalid(client):
    assert client.post("/api/videos", files={"file": ("bad.mp4", b"garbage")}).status_code == 422
    assert client.post("/api/videos", files={"file": ("bad.jpg", b"garbage")}).status_code == 415
    assert client.post("/api/videos", headers={"origin": "https://example.com"}).status_code == 403
    assert client.get("/api/sightings/98765").status_code == 404
    assert client.get("/api/jobs/" + str(uuid4()) + "/play").status_code == 404


def test_failure_and_retry(client):
    broken = uuid4()
    with db.begin() as c:
        c.execute(
            text("insert into videos values(:id,'missing.mp4','test',1,320,240,25,1,now())"),
            dict(id=broken),
        )
        c.execute(text("insert into jobs(id) values(:id)"), dict(id=broken))
    run(once=True)
    assert client.get("/api/jobs").json()[0]["status"] == "failed"
    url = f"/api/jobs/{broken}/retry"
    assert client.post(url, json={}).is_success
    hold = f"/api/jobs/{broken}/hold"
    assert client.post(hold, json={}).is_success
    assert client.post(hold, json={}).status_code == 409
    run(once=True)
    assert client.get("/api/jobs").json()[0]["status"] == "held"
    assert client.post(url, json={}).is_success
    assert client.post(url, json={}).status_code == 409
    run(once=True)
    assert client.get("/api/jobs").json()[0]["error"]


def test_same_recording_is_rejected_twice(client, tmp_path):
    path = clip(tmp_path / "same.mp4", "navy", 1)
    with path.open("rb") as f:
        assert client.post("/api/videos", files={"file": ("first.mp4", f)}).status_code == 202
    with path.open("rb") as f:
        again = client.post("/api/videos", files={"file": ("second.mp4", f)})
    assert again.status_code == 409 and "first.mp4" in again.json()["detail"]
    with db.begin() as c:
        c.execute(text("delete from jobs where id in (select id from videos where name='first.mp4')"))
        c.execute(text("delete from videos where name='first.mp4'"))


def test_search_ignores_spaces_and_case(client):
    assert client.get("/api/sightings", params={"q": " mh 02-ab "}).status_code == 200
    assert client.get("/api/vehicles", params={"q": "%"}).status_code == 200


def test_two_videos_one_registration(client):
    import subprocess

    source = Path("data/videos/india/p30628022.mp4")
    reference = Path("data/evidence/highway.expected")
    if not source.exists() or not reference.exists():
        pytest.skip("Requires licensed local clip and independently transcribed highway plate")
    expected = reference.read_text().strip()
    for i in range(2):
        path = Path(f".local/test{i}.mp4")
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-ss",
                str(i * 2),
                "-i",
                str(source),
                "-t",
                "1.5",
                "-vf",
                "crop=960:540:2640:1060",
                "-c:v",
                "libx264",
                "-threads",
                "2",
                "-crf",
                "15",
                str(path),
            ],
            check=True,
        )
        with path.open("rb") as f:
            response = client.post("/api/videos", files={"file": (f"clip{i}.mp4", f)})
        assert response.status_code == 202, response.text
        assert (UPLOADS / response.json()["id"]).exists()
    run(once=True)
    jobs = client.get("/api/jobs").json()
    assert [j["status"] for j in jobs[:2]] == ["done", "done"]
    found = client.get("/api/vehicles", params={"q": expected}).json()
    assert len(found) == 1 and found[0]["videos"] == 2 and found[0]["count"] == 2
    hits = client.get("/api/sightings", params={"vehicle": found[0]["id"], "status": "confirmed"}).json()
    assert len(hits) == 2 and hits[0]["plate"] == expected
    before = len(client.get("/api/sightings").json())
    with db.begin() as c:
        c.execute(text("update jobs set status='queued' where status='done'"))
    run(once=True)
    assert len(client.get("/api/sightings").json()) == before
    assert client.get("/api/vehicles", params={"q": expected}).json()[0]["count"] == 2
    hits = client.get(
        "/api/sightings",
        params={"vehicle": client.get("/api/vehicles", params={"q": expected}).json()[0]["id"]},
    ).json()
    sid = hits[0]["id"]
    assert len(client.get(f"/api/sightings/{sid}").json()["evidence"]) >= 3
    assert client.get(f"/api/sightings/{sid}/image").content[:2] == bytes([255, 216])
    assert (
        client.get(
            "/api/jobs/" + hits[0]["job_id"] + "/play", headers={"Range": "bytes=0-99"}
        ).status_code
        == 206
    )

    path = f"/api/sightings/{sid}"
    detail = client.get(path).json()
    frame = detail["evidence"][0]["frame"]
    assert client.get(f"{path}/frames/{frame}").headers["content-type"] == "image/jpeg"
    assert client.get(f"{path}/frames/99999").status_code == 404
    assert client.get("/api/summary").json()["sightings"] == before
    body = dict(plate="bad", version=0, reviewer="QA", reason="Verify evidence")
    assert client.post(path + "/review", json=body).status_code == 422
    body.update(unlink=True)
    assert client.post(path + "/review", json=body).is_success
    assert client.post(path + "/review", json=body).status_code == 409
    changed = client.get(path).json()
    assert changed["vehicle_id"] is None and changed["reviewed"]
    body.update(unlink=False, plate=expected, version=changed["history"][0]["id"])
    assert client.post(path + "/review", json=body).is_success
    restored = client.get(path).json()
    assert restored["vehicle_id"] == found[0]["id"] and len(restored["history"]) == 2
    assert restored["evidence"] == detail["evidence"]


def test_database_outage_returns_readable_503(monkeypatch):
    def down(*args, **kwargs):
        raise OperationalError("SELECT 1", {}, Exception("connection refused"))

    monkeypatch.setattr(api, "rows", down)
    response = TestClient(api.app, raise_server_exceptions=False).get("/api/jobs")
    assert response.status_code == 503
    assert "database is unavailable" in response.json()["detail"]


def fragment(number, start, *texts):
    reads = [
        dict(frame=start + i * 3, raw=raw, ocr=0.95, detector=0.9, box=[0, 0, 10, 10])
        for i, raw in enumerate(texts)
    ]
    return dict(track=number, start=start, end=reads[-1]["frame"], reads=reads, quality=1, path={})


def test_split_pass_becomes_one_sighting_without_losing_confirmation():
    plate = "KA01AB1234"
    joined = merge([fragment(1, 0, plate, plate), fragment(2, 30, plate)], 30)
    assert [(t["status"], t["agree"]) for t in joined] == [("confirmed", 3)]

    far_apart = merge([fragment(1, 0, plate), fragment(2, 300, plate)], 30)
    assert len(far_apart) == 2

    noisy = fragment(2, 30, plate, *["XX12345"] * 5)
    noisy["reads"] = [r if r["raw"] == plate else dict(r, ocr=0.3) for r in noisy["reads"]]
    kept = merge([fragment(1, 0, plate, plate, plate), noisy], 30)
    assert len(kept) == 2
    assert kept[0]["status"] == "confirmed"


@pytest.fixture
def recording(client, tmp_path):
    """One processed synthetic recording, removed again afterwards."""
    jid = uuid4()
    clip(tmp_path / "v.mp4", "teal")
    database.UPLOADS.mkdir(parents=True, exist_ok=True)
    (database.UPLOADS / str(jid)).write_bytes((tmp_path / "v.mp4").read_bytes())
    tracks = process(
        database.UPLOADS / str(jid), database.OUTPUTS / str(jid), FakeEngine(), lambda p: None
    )
    with db.begin() as c:
        c.execute(
            text("insert into videos values(:id,'demo.mp4',:sha,1,640,360,18,2,now())"),
            dict(id=jid, sha=str(jid)),
        )
        c.execute(text("insert into jobs(id) values(:id)"), dict(id=jid))
        save(c, dict(id=jid, fps=18), tracks, "fake")
    yield str(jid)
    client.request("DELETE", f"/api/jobs/{jid}", json={"confirm": "demo.mp4"})


def test_investigation_data_comes_from_stored_reads(client, recording):
    data = client.get(f"/api/jobs/{recording}/tracks").json()
    track = data["tracks"][0]
    assert track["full_path"] and len(track["path"]) >= len(track["evidence"]) >= 3
    assert client.get(f"/api/jobs/{recording}/thumbnail").headers["content-type"] == "image/jpeg"
    assert (
        client.get(f"/api/jobs/{recording}/original", headers={"range": "bytes=0-9"}).status_code == 206
    )
    assert client.get(f"/api/jobs/{recording}/heatmap").json()["points"]
    quality = client.get(f"/api/sightings/{track['id']}/quality").json()
    assert len(quality) == len(track["evidence"])
    assert "Low contrast" in quality[0]["flags"]
    detail = client.get(f"/api/sightings/{track['id']}").json()
    assert detail["candidates"][0]["text"] == "MH02AB1234"
    assert all(c["passed"] for c in detail["machine"]["checks"])
    stats = client.get("/api/analytics", params={"video": recording}).json()
    assert stats["sightings"] == 1 and stats["status"]["confirmed"] == 1
    assert sum(stats["detector_bins"]) == stats["reads"]
    assert client.get("/api/health").json()["database"]
    page = client.get("/api/sightings", params={"limit": 1, "sort": "plate", "video": recording})
    assert page.headers["x-total-count"] == "1" and len(page.json()) == 1
    assert client.get("/api/sightings", params={"pending": True, "video": recording}).json() == []


def test_evidence_package_is_complete_and_marks_manual_results(client, recording):
    sid = client.get(f"/api/jobs/{recording}/tracks").json()["tracks"][0]["id"]
    body = dict(plate="MH02AB1235", reviewer="QA", reason="checked frame", version=0)
    assert client.post(f"/api/sightings/{sid}/review", json=body).is_success
    response = client.get("/api/export/sightings", params={"ids": str(sid)})
    with zipfile.ZipFile(io.BytesIO(response.content)) as z:
        names = z.namelist()
        meta = json.loads(z.read("metadata.json"))["records"][0]
        assert b"set by manual review" in z.read("report.html")
        for line in z.read("SHA256SUMS.txt").decode().splitlines():
            digest, name = line.split("  ")
            assert hashlib.sha256(z.read(name)).hexdigest() == digest
    assert {f"sighting-{sid}/{n}" for n in ("crop.jpg", "frame.jpg", "reads.csv", "clip.mp4")} <= set(
        names
    )
    assert meta["decided_by"] == "manual review" and meta["model_result"]["plate"] == "MH02AB1234"
    vehicle = client.get(f"/api/sightings/{sid}").json()["vehicle_id"]
    profile = client.get(f"/api/vehicles/{vehicle}").json()
    assert profile["history"] and profile["conflicts"][0]["text"] == "MH02AB1234"
    assert client.get(f"/api/export/vehicles/{vehicle}").headers["content-type"] == "application/zip"


def test_deletion_needs_the_name_and_removes_files(client, recording):
    url = f"/api/jobs/{recording}"
    assert client.request("DELETE", url, json={"confirm": "wrong"}).status_code == 422
    evil = {"origin": "https://example.com"}
    assert client.request("DELETE", url, json={"confirm": "demo.mp4"}, headers=evil).status_code == 403
    assert client.request("DELETE", url, json={"confirm": "demo.mp4"}).is_success
    assert not (database.UPLOADS / recording).exists() and not (database.OUTPUTS / recording).exists()
    assert client.get(url + "/tracks").status_code == 404


def test_optional_password(client, monkeypatch):
    monkeypatch.setenv("PLATEREADER_PASSWORD", "s3cret")
    assert client.get("/api/summary").status_code == 401
    assert client.get("/api/summary", auth=("any", "wrong")).status_code == 401
    assert client.get("/api/summary", auth=("any", "s3cret")).status_code == 200


def test_search_terms_are_not_logged():
    import logging

    record = logging.LogRecord("x", 20, "f", 1, "%s", ("/api/sightings?q=MH02AB1234&limit=1",), None)
    Redact().filter(record)
    assert "MH02" not in record.getMessage() and "limit=1" in record.getMessage()


def test_dataset_workspace(client, tmp_path):
    with db.begin() as c:
        c.execute(text("delete from dataset_images"))
    jpg = cv2.imencode(".jpg", np.full((100, 200, 3), 90, np.uint8))[1].tobytes()
    bad = client.post(
        "/api/dataset", files={"file": ("a.jpg", jpg)}, data={"source": "Pexels clip", "licence": "x1"}
    )
    assert bad.status_code == 422
    form = {"source": "my own photo", "licence": "own work"}
    iid = client.post("/api/dataset", files={"file": ("a.jpg", jpg)}, data=form).json()["id"]
    assert client.post("/api/dataset", files={"file": ("b.jpg", jpg)}, data=form).status_code == 409
    assert client.get("/api/dataset/export/yolo").status_code == 409
    body = dict(boxes=[dict(x=50, y=25, w=100, h=50, plate="ab12")], split="train", reviewed=True)
    assert client.put(f"/api/dataset/{iid}", json=body).is_success
    body["boxes"][0]["w"] = 500
    assert client.put(f"/api/dataset/{iid}", json=body).status_code == 422
    with zipfile.ZipFile(io.BytesIO(client.get("/api/dataset/export/yolo").content)) as z:
        assert z.read(f"labels/train/{iid}.txt").decode() == "0 0.500000 0.500000 0.500000 0.500000"
        assert b"own work" in z.read("provenance.csv")
    assert client.request("DELETE", f"/api/dataset/{iid}").is_success
