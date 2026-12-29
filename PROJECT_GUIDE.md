# Number Plate Reader: complete project guide

State as of 2026-12-29.

## 1. What it is

A local application that analyses recorded road video, finds Indian number plates, reads them, and keeps a searchable history with the evidence behind every result. It runs on one Windows computer and is reachable only from that computer.

It is a working prototype. It is not ready for enforcement or unattended decisions.

## 2. Features

**Video processing** (unchanged pipeline)
- Batch upload of MP4 or AVI (500 MB, 5 minutes, up to 4K each); unreadable files and exact duplicates are rejected.
- One serial worker with progress, hold, resume and retry. Annotated H.264 output.

**Recognition** (unchanged rules)
- Detects and tracks plates, reads the best 18 views, votes across frames, checks the Indian format.
- Every sighting is **confirmed**, **uncertain** or **unreadable**, with the rules it passed or failed.

**Pages**

| Page | What it does |
|---|---|
| Overview | A live picture of how readings became sightings, totals, items waiting for review, latest sightings |
| Videos | Upload, search the library by name, list or grid, hold, resume, retry, delete with typed confirmation |
| Investigate | Player with box overlay, stepping and speed; full-width event timeline; status filter for tracks; track inspector with each reading and its score |
| Vehicles | Search and sort confirmed registrations; history, conflicting reads, review log, evidence export |
| Sightings | Search by registration and video, sortable columns, paging; selection, CSV and evidence export |
| Sighting details | Identity, character disagreement, candidate readings (each can be used as the correction), detection frame, review, playback |
| Review | Queue of unconfirmed sightings with evidence and a decision form that moves to the next |

**Getting around.** The dock has four sections (Plates holds Sightings, Vehicles and Review), the sun button switches between the dawn and night themes, and a sighting row opens a preview. Press any registration to lift it off the page as a solid 3D plate; the same plate opens from the red pop-out in the detection picture. There is no on-screen blur: cover or crop registrations yourself before sharing a screenshot.

The image-labelling and System pages were removed from the dashboard (recordings are still deleted from Videos). Its API, tables and stored images are unchanged ([docs/API.md](docs/API.md)).

**Evidence packages** are ZIP files (up to 40 sightings): crop, frame, readings CSV, clip, an HTML report that marks manual corrections, metadata and SHA-256 checksums. Print the report for a PDF.

**Human review** requires a reviewer and reason, keeps the model evidence, and rejects stale saves.

**Safety.** Loopback only; same-origin writes; content security policy; optional password; search terms removed from access logs; deletion only on request with the recording's exact name.

## 3. Technology

| Layer | Used |
|---|---|
| Language | Python 3.11, TypeScript |
| API | FastAPI, Uvicorn |
| Database | PostgreSQL 17 in Docker Compose, SQLAlchemy, Psycopg |
| Frontend | React 19, Vite, plain CSS, WebGL drawn on a worker, Mona Sans, Overpass Mono and Barlow fonts and Lucide icons (bundled, no CDN), native HTML video |
| Plate detector | Open Image Models YOLOv9-s 608, ONNX, on the GPU (CUDA) |
| Text reading | RapidOCR 1.4.4 with PP-OCRv4, on the CPU |
| Video | OpenCV for decoding, FFmpeg for H.264 output |
| Testing | pytest, Vitest, Playwright with Edge, Ruff, Prettier |
| Experiments only | Ultralytics YOLO11n (training), Tesseract (comparison) |

Hardware used: Ryzen 7 7840HS, RTX 4060 Laptop 8 GB, 16 GB RAM, Windows 11.

## 4. How it works

1. The browser uploads a video. The API checks it and stores it.
2. The worker picks up the job.
3. It detects plates about nine times per second and groups them into tracks using position and motion.
4. Faint detections can keep a track alive but never vote on its text.
5. It reads the best crops of each track.
6. It votes. A sighting is confirmed only when all of these hold:
   - the text is a valid Indian format;
   - at least three frames agree;
   - the mean OCR score is at least 80%;
   - at least three reads have both good detector and good OCR scores;
   - no rival reading is comparably strong;
   - at least half of the reads agree.
7. It saves sightings and frame evidence to PostgreSQL and renders the annotated video.
8. The dashboard displays the stored results.

## 5. Main files

| File | Job |
|---|---|
| `start.ps1`, `launch.py` | Start the database, API and worker |
| `api.py` | Upload, jobs, sightings, review, media |
| `insights.py` | Health, analytics, tracks, quality, heatmap, export, deletion |
| `dataset.py` | Annotation API |
| `security.py`, `common.py` | Password, headers, log redaction, shared queries |
| `worker.py`, `pipeline.py`, `vision.py`, `recognition.py` | Queue, analysis, detection and OCR, tracking and voting |
| `database.py`, `schema.sql` | Storage |
| `frontend/main.tsx`, `ui.tsx`, `pages/`, `styles/` | Dashboard |
| `backfill_paths.py`, `reprocess.py` | Fill positions for older records; rebuild results |
| `experiments.py`, `evaluate_*.py`, `external_eval.py`, `benchmark.py` | Measurements |
| `test_app.py`, `browser_check.py`, `qa.py` | Tests |

**Database tables:** `videos`, `jobs`, `vehicles`, `sightings`, `plate_reads`, `review_events`, `dataset_images`, `dataset_boxes`, `schema_history`.

**API:** [docs/API.md](docs/API.md), or `/docs` while running.

## 6. What was done, in order

**1. Research.** Feasibility study, checking datasets and videos, recording sources and licences.

**2. First implementation** (to `e04deec`). Upload, queue, detector, OCR, voting, PostgreSQL, dashboard. A YOLO11n detector was trained for 12 epochs on a Gujarat dataset and then not adopted.

**3. First review** (`review/final-audit`).
- Restricted OCR to plate characters, better two-line handling, retries.
- Removed signs and logos from the registration list.
- Final labels drawn on the video.
- Fixed duplicate uploads, search, database-outage handling and worker reconnect.

**4. Intelligence upgrade** (`upgrade/intelligence`, to `3916ae1`).
- Weak-detection bridging and stricter confirmation.
- Per-character evidence and logged manual correction.
- Redesigned dashboard with Analytics and Models pages.
- Batch upload, hold and resume, timeline, CSV and PDF, safer media replacement.
- Wider detector and OCR comparisons.

**5. Follow-up fixes** (to `6665428`).
- Joined split passes; the library went from 51 to 48 sightings.
- Kept filters after opening a sighting; added "Next to review".
- Stopped manual corrections counting as model successes.
- Reprocessed the three demo videos.

**6. Version 2** (`upgrade/v2`).
- Rebuilt the dashboard with a new design system and the pages above.
- Added box positions, quality measurements, evidence packages, deletion, the dataset workspace and optional password.
- Ran a frame-selection experiment; no change to production selection.

**7. Visual upgrade** (`upgrade/visual`).
- New visual design across every page; three-column investigation workspace.
- Command palette, keyboard navigation, sighting preview, sortable tables, timeline zoom.
- Removed the image-labelling page from the dashboard only.
- Fixed privacy blur leaving the registration labels on the video readable.

**8. Studio layout** (`upgrade/studio`).
- Dawn and night themes over a WebGL light field, glass panels, a floating dock and a full-width timeline.
- 3D map drawn on a canvas from stored box positions; no new library.
- Layout ideas from the Frigate demo, Frame.io and Plate Recognizer; no code or assets were copied.

- The Analytics and AI lab pages were later removed from the dashboard; their API and data remain.

- Later removed at the owner's request: command palette, keyboard shortcuts, privacy blur, 3D map, the annotated-video switch in the player, extra filters and several Overview panels. Annotated videos are still produced and can be opened from Videos.

## 7. Measured results

**Stored library:** 3 videos (54 seconds), 48 sightings: 13 confirmed, 24 uncertain, 11 unreadable; 538 frame reads.

**Against 22 registrations that could be read with certainty by eye:**

| Measure | Result |
|---|---:|
| Confirmed correctly | 11 of 22 |
| Read exactly, any status | 17 of 22 |
| Confirmed text contradicting the reference | 0 |

Two further confirmations match plates that could not be fully verified by eye. These videos were also used to tune the method, so expect lower figures on new footage.

**OCR comparison** (exact, out of 22): adaptive PP-OCRv4 17, single-line PP-OCRv4 13, Tesseract 6.

**Detector comparison** (AP50):

| Image set | Pretrained YOLOv9-s | Gujarat YOLO11n |
|---|---:|---:|
| Gujarat validation (71 images) | 94.0% | 100% |
| DataCluster (47) | 91.8% | 53.0% |
| deepakat002 (160) | 31.3% | 6.1% |
| Kedarsai scenes (134) | 88.6% | 21.9% |

The trained model looks near-perfect on its own validation set because those photos resemble its training photos. It fails elsewhere, so the pretrained model is used.

**Frame selection** (development clips, 22 certain registrations; [details](MODEL_EVALUATION.md)): the current "best 18 by quality" read 17 exactly and confirmed 11, as good as or better than every alternative tried.

**Speed and resources** (RTX 4060 Laptop, Ryzen 7 7840HS, 16 GB):
- The three stored clips (54 s) took 198 s including rendering.
- One 4K clip of 20.8 s took 155 s in a separate run. Peak GPU memory 1114 MiB for the whole device, 78 °C, 86% utilisation; the server processes peaked at 1.8 GB RAM, with the machine at about 15 GB in use.
- With 48 sightings, list and analytics requests answered in 14 to 57 ms and pages showed their content in 0.2 to 0.55 s.

## 8. Run it

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

Open http://127.0.0.1:8010. Press Ctrl+C to stop, then `docker compose stop db`. Never run `docker compose down -v`; it deletes the database.

After changing the frontend, run `npm.cmd --prefix frontend run build`. For a password, set `PLATEREADER_PASSWORD` in `.env` and restart.

**Upgrading an older library.** Starting the app applies the additive schema change. Run `python backfill_paths.py` once so old sightings get box positions; it only fills the empty position column.

**Rolling back.** The change adds one column and two tables that older code ignores, so switching to `upgrade/intelligence` and rebuilding the frontend is enough. Restore any database dump into a new database and check it before replacing anything.

Tests: see [TESTING.md](TESTING.md).

## 9. Limitations

See [LIMITATIONS.md](LIMITATIONS.md). The main ones: hard plates often fail; a consistently misread character can be confirmed; matching text is not proof of the same vehicle; there is no independent test set; it is a single-user local tool; licences must be reviewed before sharing; footage and exports contain real number plates.

## 10. Next steps

1. Label a new video that played no part in tuning and score it.
2. Collect a rights-cleared, varied set of Indian plates through the annotation API and fine-tune the text reader.
3. Test installation on a second computer.

## More detail

[Architecture](ARCHITECTURE.md) · [Model evaluation](MODEL_EVALUATION.md) · [Limitations](LIMITATIONS.md) · [Datasets and licences](DATASET_AND_LICENCE_REGISTER.md) · [Testing](TESTING.md) · [Development log](DEVELOPMENT_LOG.md)
