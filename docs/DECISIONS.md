# Decision log

Local research stack chosen on 2026-12-26. Review licences before redistributing models, data or footage.

| # | Decision | Why | Cost / alternative |
|---|---|---|---|
| D1 | YOLO11n via Ultralytics | Requested; small; easy fine-tuning; fits 8 GB | AGPL-3.0 covers the code and trained weights. Publishing the whole project under AGPL-3.0 complies. A private company codebase needs an Ultralytics Enterprise licence. For closed source, use an Apache-licensed detector (e.g. YOLOX-Nano) instead. Approved for local research. |
| D2 | PaddleOCR models through ONNX Runtime, not the PaddlePaddle framework | Same model family, much smaller install, avoids two GPU frameworks in one process on Windows | If newer PP-OCR versions or fine-tuning are needed, revisit |
| D3 | ByteTrack plus per-track text voting | One frame's read is unreliable; voting is the main accuracy gain | A hand-written centroid tracker is enough if ByteTrack struggles with tiny boxes |
| D4 | One polling worker process, job table in PostgreSQL | One job at a time needs no broker | |
| D5 | Only confirmed readings create or link vehicles | A wrong record is worse than a missing one | Some plates appear only as "uncertain" |
| D6 | Annotated output re-encoded to H.264 with FFmpeg | Browser playback | Extra encode step |
| D7 | Indian footage is primary; AGH (Polish plates) only tests the video pipeline | Has ground truth; not Indian | AGH never enters training or Indian accuracy figures |
| D8 | No datasets, videos or weights in git | Licences vary; plates are personal data | Sources are recorded in DATASET_AND_VIDEO_SOURCES.md; Pexels forbids bulk copying, so videos are fetched manually |


## Implemented choices
The owner accepted local AGPL research. The YOLO11n experiment did not transfer well to two of three demo videos. Use the pretrained plate detector by default. The worker uses deterministic overlap, motion prediction and confirmed-text merging instead of ByteTrack. Verify difficult occlusion cases before relying on counts. SQLAlchemy executes versioned SQL directly for this first schema.
