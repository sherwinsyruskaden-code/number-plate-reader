"""A small annotation workspace for plate images the user is entitled to train on."""

import csv
import hashlib
import io
import zipfile
from uuid import UUID, uuid4

import cv2
import numpy as np
from fastapi import APIRouter, Form, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field
from sqlalchemy import text

import database
from common import media, one, rows
from database import db

router = APIRouter(prefix="/api/dataset")
LIMIT = 15_000_000


def folder():
    path = database.UPLOADS.parent / "dataset"
    path.mkdir(parents=True, exist_ok=True)
    return path


@router.get("")
def images():
    found = rows("SELECT * FROM dataset_images ORDER BY created DESC")
    boxes = rows("SELECT image_id,x,y,w,h,plate FROM dataset_boxes ORDER BY id")
    for image in found:
        image["boxes"] = [b for b in boxes if b["image_id"] == image["id"]]
    return found


@router.post("", status_code=201)
def add(file: UploadFile, source: str = Form(), licence: str = Form()):
    source, licence = source.strip(), licence.strip()
    if len(source) < 3 or len(licence) < 2:
        raise HTTPException(422, "Record where the image came from and what allows training on it.")
    if "pexels" in (source + " " + licence).lower():
        raise HTTPException(422, "Pexels terms do not allow using its material for model training.")
    data = file.file.read(LIMIT + 1)
    if len(data) > LIMIT:
        raise HTTPException(413, "Images may be up to 15 MB")
    img = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) if data else None
    if img is None or max(img.shape[:2]) > 8000:
        raise HTTPException(422, "Choose a readable JPEG or PNG up to 8000 pixels.")
    digest = hashlib.sha256(data).hexdigest()
    if rows("SELECT 1 FROM dataset_images WHERE sha256=:s", s=digest):
        raise HTTPException(409, "This image is already in the dataset.")
    iid = uuid4()
    # Re-encoding drops camera metadata such as location.
    target = folder() / f"{iid}.jpg"
    cv2.imwrite(str(target), img, [cv2.IMWRITE_JPEG_QUALITY, 95])
    try:
        with db.begin() as c:
            c.execute(
                text("""INSERT INTO dataset_images(id,name,sha256,width,height,source,licence)
                  VALUES(:id,:name,:sha,:w,:h,:source,:licence)"""),
                dict(
                    id=iid,
                    name=(file.filename or "image")[-200:],
                    sha=digest,
                    w=img.shape[1],
                    h=img.shape[0],
                    source=source[:300],
                    licence=licence[:100],
                ),
            )
    except Exception:
        target.unlink(missing_ok=True)
        raise
    return {"id": iid}


@router.get("/{iid}/image")
def image(iid: UUID):
    one("SELECT id FROM dataset_images WHERE id=:id", id=iid)
    return media(folder() / f"{iid}.jpg")


class Box(BaseModel):
    x: int = Field(ge=0)
    y: int = Field(ge=0)
    w: int = Field(gt=0)
    h: int = Field(gt=0)
    plate: str = Field(default="", max_length=16)


class Annotation(BaseModel):
    boxes: list[Box] = Field(max_length=100)
    split: str = Field(pattern="^(unassigned|train|val|test)$")
    reviewed: bool


@router.put("/{iid}")
def annotate(iid: UUID, body: Annotation):
    size = one("SELECT width,height FROM dataset_images WHERE id=:id", id=iid)
    if any(b.x + b.w > size["width"] or b.y + b.h > size["height"] for b in body.boxes):
        raise HTTPException(422, "A box extends past the image.")
    with db.begin() as c:
        c.execute(
            text("UPDATE dataset_images SET split=:split,reviewed=:reviewed WHERE id=:id"),
            dict(id=iid, split=body.split, reviewed=body.reviewed),
        )
        c.execute(text("DELETE FROM dataset_boxes WHERE image_id=:id"), dict(id=iid))
        for b in body.boxes:
            c.execute(
                text("INSERT INTO dataset_boxes(image_id,x,y,w,h,plate) VALUES(:id,:x,:y,:w,:h,:plate)"),
                dict(b.model_dump(), id=iid, plate=b.plate.upper().strip()),
            )
    return {"id": iid}


@router.delete("/{iid}")
def remove(iid: UUID):
    with db.begin() as c:
        if not c.scalar(text("DELETE FROM dataset_images WHERE id=:id RETURNING id"), dict(id=iid)):
            raise HTTPException(404, "Record not found")
    (folder() / f"{iid}.jpg").unlink(missing_ok=True)
    return {"deleted": str(iid)}


@router.get("/export/yolo")
def export():
    """Reviewed images with a split, in YOLO layout with provenance and transcriptions."""
    chosen = [i for i in images() if i["reviewed"] and i["split"] != "unassigned"]
    if not chosen:
        raise HTTPException(409, "Mark images reviewed and assign a split before exporting.")
    out = io.BytesIO()
    provenance, plates = io.StringIO(), io.StringIO()
    p, t = csv.writer(provenance), csv.writer(plates)
    p.writerow(["image", "split", "source", "licence", "sha256"])
    t.writerow(["image", "box", "plate"])
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for i in chosen:
            name, split = str(i["id"]), i["split"]
            z.write(folder() / f"{name}.jpg", f"images/{split}/{name}.jpg")
            lines = []
            for n, b in enumerate(i["boxes"]):
                lines.append(
                    f"0 {(b['x'] + b['w'] / 2) / i['width']:.6f} {(b['y'] + b['h'] / 2) / i['height']:.6f} "
                    f"{b['w'] / i['width']:.6f} {b['h'] / i['height']:.6f}"
                )
                t.writerow([name, n, b["plate"]])
            z.writestr(f"labels/{split}/{name}.txt", "\n".join(lines))
            p.writerow([name, split, i["source"], i["licence"], i["sha256"]])
        z.writestr(
            "data.yaml",
            "path: .\ntrain: images/train\nval: images/val\ntest: images/test\nnames:\n  0: license_plate\n",
        )
        z.writestr("provenance.csv", provenance.getvalue())
        z.writestr("plates.csv", plates.getvalue())
    return Response(
        out.getvalue(),
        media_type="application/zip",
        headers={
            "Content-Disposition": 'attachment; filename="plate-dataset.zip"',
            "Cache-Control": "private, no-store",
        },
    )
