# Number Plate Reader

Finds and reads Indian number plates in recorded road video, and shows the evidence behind every result.

One video frame is often too blurred to trust. It follows each plate across many frames, reads the best ones and lets the readings vote. A registration is confirmed only when enough good readings agree; otherwise it is marked uncertain and a person can review it.

![Overview: 538 readings pass through a lens and become 48 confirmed, uncertain or unreadable sightings](docs/overview.png)

## What it does

- Upload MP4 or AVI recordings. A background worker detects, tracks and reads the plates.
- Investigate a recording with boxes over the video, an event timeline and every reading with its score.
- Review uncertain sightings. Each correction needs a reviewer and a reason, and the original evidence is kept.
- Search registrations across recordings and export CSV or evidence packages with SHA-256 checksums.

## How it works

```mermaid
flowchart LR
  A[Video] --> B[YOLOv9 plate detector<br/>ONNX, GPU]
  B --> C[Tracking]
  C --> D[Best 18 views]
  D --> E[PP-OCRv4<br/>text reading]
  E --> F[Vote and format check]
  F --> G[(PostgreSQL)]
  G --> H[FastAPI]
  H --> I[React dashboard]
```

| Part | Used |
|---|---|
| Backend | Python 3.11, FastAPI, PostgreSQL 17, SQLAlchemy |
| Recognition | YOLOv9-s (Open Image Models), RapidOCR with PP-OCRv4, OpenCV, FFmpeg |
| Frontend | React 19, TypeScript, Vite, plain CSS, WebGL on a worker |
| Tests | pytest, Vitest, Playwright, Ruff, Prettier |

## Results

Measured on 22 plates in the demo clips that could be read with certainty by eye:

| Measure | Result |
|---|---:|
| Read exactly, any status | 17 of 22 |
| Confirmed correctly | 11 of 22 |
| Confirmed with wrong text | 0 |

These clips were also used to tune the method, so expect lower figures on new footage.

A YOLO11n detector trained for this project scored almost perfectly on its own validation images but found only 6% to 53% (AP50) on other image sets, so the pretrained detector is used. See [model evaluation](MODEL_EVALUATION.md).

## Run it

Windows with Python 3.11 (py launcher), uv, Node 24, FFmpeg and Docker Desktop. An NVIDIA GPU is optional; set `$env:PLATEREADER_CPU="1"` to use the CPU.

```powershell
.\setup.ps1
.\start.ps1
```

Open http://127.0.0.1:8010 and upload a video. No footage, datasets or model weights are included; setup downloads the detector. Installation on a second computer has not been tested.

Stop with Ctrl+C, then `docker compose stop db`. Do not run `docker compose down -v`; it deletes the database. Test commands are in [TESTING.md](TESTING.md).

## Limits

It is a working prototype for one user on one computer, not a tool for enforcement or unattended decisions. Distant, blurred and stylised plates often fail, and matching text does not prove two sightings are the same vehicle. Number plates are personal data: keep footage, exports and screenshots private. More in [limitations](LIMITATIONS.md).

## More detail

[Complete guide](PROJECT_GUIDE.md) · [Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Database](docs/DATABASE_SCHEMA.md) · [API](docs/API.md) · [Review report](REVIEW_REPORT.md) · [Datasets and licences](DATASET_AND_LICENCE_REGISTER.md) · [Development log](DEVELOPMENT_LOG.md)
