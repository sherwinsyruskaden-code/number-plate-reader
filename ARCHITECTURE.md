# Number Plate Reader architecture

The installed application is a single-user Windows service with a separate serial analysis process. All traffic stays on loopback. Start with start.ps1, then use /docs for the interactive API.

## Recording lifecycle

1. launch.py starts Uvicorn on 127.0.0.1:8010 and supervises a child worker. The React 19 TypeScript bundle uses same-origin requests, native video, SVG and local system fonts. Hash routes preserve deep links.
2. POST /api/videos receives one file at a time. The batch client reports upload and analysis separately. The server checks host, origin for browser writes, content length, media type via probing, dimensions, duration and duplicate content. A byte hash detects identical files only. The original is stored by UUID in data/uploads.
3. A PostgreSQL advisory lock limits workers per schema. Jobs move from queued to processing to done or failed. A queued job can be held, then resumed through retry. Started jobs cannot be held. Interrupted work is queued again at startup. A failed job needs an explicit retry. Progress on analysis runs up to 85%, followed by rendering.
4. The worker loads models lazily. pipeline.py samples around 9 frames/s, uses vision.py for plate proposals and keeps up to 18 crops per active track by area, Laplacian variance and detector score. Finished tracks release their crops. recognition.py associates boxes by overlap, velocity and short-range proximity. Weak detections only maintain continuity inside the strong observation window.
5. The CPU recognizer handles single and split rows, constrained decoding, retries and contrast enhancement. Exact normalized candidates compete by summed frame support. Confirmation requires a valid pattern, at least three agreeing distinct frames, mean score at least 0.80, three readings with detector >=0.35 and OCR >=0.75, no valid rival reaching 45% of winner weight and at least half the grouped reads. Text agreement cannot prove identity.
6. Rendering interpolates track positions and encodes a silent annotated H.264 output. Media is built under data/outputs in staging. A previous directory is retained during the database replacement transaction for rollback on ordinary exceptions. A hard crash can still leave partial files. Back up PostgreSQL and both media directories together.
7. GET /api/jobs drives polling. A status, count or revision change invalidates dependent views. Sightings are filtered, sorted and paged by the server. Routers in insights.py and dataset.py serve analytics, investigation data, evidence packages, deletion and annotation. Each sighting stores its box positions, which the browser draws over the original video; older rows are filled once by backfill_paths.py. Frame crops are decoded once per sighting and cached in the job's output folder. GET /api/evaluation reads the versioned aggregate research snapshot independently.

## Persistence and review

The local Compose volume holds PostgreSQL. database.init serializes idempotent DDL. schema.sql adds job timing, revision, reviewed state, glyph arrays, hash and audit indexes and schema_history. Version 3 replaces the job check constraint once to permit held. Old records retain null timing and glyph data.

One video owns one job and many sightings. A sighting owns frame readings. Confirmed sightings reference a unique registration. Manual decisions lock the sighting and job, compare the latest event ID, validate the reviewer and note, upsert a registration or unlink, append review_events and increment the job revision in one transaction. A stale save returns 409. No automatic fuzzy merges. Unlinked vehicle rows are omitted from the directory. Events retain job and track identifiers independently of evidence deletion. reprocess.py excludes reviewed jobs. Reviewer names are self-reported. A manual decision changes the library, while rendered labels and original OCR remain frozen. The evidence explanation recomputes the current rules from the stored readings.

## Operational boundaries

Use a trusted local account. An optional HTTP Basic password, no TLS, no internet-facing deployment. PostgreSQL credentials remain in ignored .env. Development tests use platereader_test and .local/test-data. Never run database tests against a schema containing valuable data. See [testing](TESTING.md) and [limitations](LIMITATIONS.md).
