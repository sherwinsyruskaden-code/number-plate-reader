"""Fine-tune only the documented Gujarat split. No video inputs."""

import hashlib
import os
import zipfile
from io import BytesIO
from pathlib import Path

import torch
from PIL import Image

root = Path(__file__).resolve().parent
os.environ["YOLO_CONFIG_DIR"] = str(root / ".local")
from ultralytics import YOLO


def prepare():
    out = root / "data/gujarat"
    seen = set()
    with zipfile.ZipFile(root / "data/datasets/paneraghanshyam.zip") as z:
        for split in ("val", "train"):
            n = 0
            for name in sorted(z.namelist()):
                if f"/images/{split}/" not in name or not name.lower().endswith(
                    (".jpg", ".jpeg", ".png")
                ):
                    continue
                item = z.getinfo(name)
                assert item.file_size < 20_000_000
                raw = z.read(name)
                Image.open(BytesIO(raw)).verify()
                key = hashlib.sha256(raw).hexdigest()
                if key in seen:
                    continue
                seen.add(key)
                label = name.rsplit(".", 1)[0].replace("/images/", "/labels/") + ".txt"
                assert z.getinfo(label).file_size < 100000
                boxes = z.read(label).decode().strip()
                for row in boxes.splitlines():
                    k, *xy = map(float, row.split())
                    assert k == 0 and len(xy) == 4 and all(0 <= v <= 1 for v in xy) and min(xy[2:]) > 0
                for kind, ext, content in [
                    ("images", Path(name).suffix, raw),
                    ("labels", ".txt", boxes.encode()),
                ]:
                    dest = out / kind / split
                    dest.mkdir(parents=True, exist_ok=True)
                    (dest / (key + ext)).write_bytes(content)
                n += 1
            print(split, n, flush=True)
    yaml = out / "plates.yaml"
    yaml.write_text(
        f"path: {out.as_posix()}\ntrain: images/train\nval: images/val\nnames: [license_plate]\n"
    )
    return yaml


if __name__ == "__main__":
    assert torch.cuda.is_available()
    yaml = prepare()
    os.chdir(root / "models")
    model = YOLO("yolo11n.pt")
    model.train(
        data=str(yaml),
        imgsz=640,
        epochs=12,
        patience=5,
        batch=8,
        device=0,
        workers=0,
        cache=False,
        fliplr=0,
        flipud=0,
        amp=False,
        plots=False,
        project=str(root / "runs"),
        name="gujarat",
        seed=17,
    )
    print("BEST", model.trainer.best)
