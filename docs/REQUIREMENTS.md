# Requirements (first release)

Status: **approved for local research on 2026-12-26**. Numbers marked *tune* are starting values.

## Scope
One local user, one uploaded video processed at a time (others queue).

Out of scope: live cameras/CCTV, gate or access control, multi-camera tracking, predictive analytics, cloud deployment, accounts/roles, training an OCR model from scratch.

## Video input
- R1 Accept MP4 and AVI. Validate by probing the file (ffprobe), not by extension.
- R2 Limits: 3840x2160, 5 minutes, 500 MB (*tune*). Reject with a reason.
- R3 Upload creates a job: `queued -> processing -> done | failed`. A failed job keeps its error message and can be retried without duplicating records.
- R4 Progress = processed frames / total, shown in the UI within 3 s of change.

## Detection
- R5 Locate all plates in a frame, including several vehicles at once.
- R6 Fine-tuned lightweight YOLO, one class `license_plate`. Detection threshold 0.35 (*tune*).
- R7 For frames wider than 1920 px, plates must still be found (tiled or higher-resolution inference).

## Recognition
- R8 Crop with a small margin; upscale small crops; handle two-line plates.
- R9 Normalise to A-Z0-9 and validate:
  standard `^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$`, BH series `^\d{2}BH\d{4}[A-Z]{1,2}$`.
  Plates outside these (older, temporary, military, diplomatic) are stored as `uncertain`, never discarded or "fixed".
- R10 Character corrections (O/0, I/1, B/8, S/5) only where the position fixes the type. The raw reading is always stored.
- R11 Every sighting is `confirmed`, `uncertain` or `unreadable`. Confirmed (*tune*): at least 3 agreeing valid reads and mean OCR confidence >= 0.80.

## Grouping and matching
- R12 Detections of one plate across consecutive frames form one sighting, not one per frame.
- R13 A confirmed plate string links to one vehicle record across all videos (exact match).
- R14 Uncertain readings are never auto-linked. The UI says matching is by plate text, not proof of vehicle identity (misreads, cloned plates).

## Storage and dashboard
- R15 Persist jobs, vehicles, sightings, per-frame reads and file references ([DATABASE_SCHEMA.md](DATABASE_SCHEMA.md)).
- R16 Pages: overview, upload + progress, vehicles, searchable sighting history (plate substring, date, status, video), sighting detail with crop/frame, annotated video playback in the browser.

## Quality
- R17 Acceptance is measured on a hand-labelled list of plates for the chosen demo clips: detection recall, exact-plate accuracy, false confirmed count, duplicate sightings. Targets are set after the first baseline; **false confirmed plates should be near zero**.
- R18 Unit tests for format validation, voting and grouping; one end-to-end test on a short clip that asserts the expected plates.
- R19 Uploads are untrusted: size limits, server-generated file names, no shell string interpolation for FFmpeg, API bound to localhost.
- R20 Plates are personal data: videos, crops and the database stay local and out of git; blur plates in published screenshots.


## Acceptance notes
See ../TESTING.md for actual validation. R17 (comprehensive labelled benchmarking) remains open. R6 was evaluated but the default is the more useful pretrained model. The registration allowlist and two-line heuristic can reject genuine plates. Video limits are enforced at ingestion. Playback annotations are provisional, while status and confidence come from the database.
