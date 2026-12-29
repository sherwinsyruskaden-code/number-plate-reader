# PostgreSQL storage

The executable schema is [schema.sql](../schema.sql). database.py creates missing tables at startup. This first version does not migrate incompatible existing schemas.

- videos holds upload UUID, original display name, hash, byte count, dimensions, fps, seconds and creation time.
- jobs shares the video primary key. Status moves from queued to processing to done or failed. Only failed jobs can be retried. Progress ranges from 0 to 1.
- vehicles holds unique normalized plate strings. The API derives upload counts and first/latest upload times from linked sightings.
- sightings links to a job, with optional vehicle, unique track per job, text, status, mean winning OCR score, agreement count, time span and local sample stem. A check requires a vehicle exactly when confirmed.
- plate_reads stores raw OCR, detector confidence, recognition score and source pixel box for each sampled frame of a retained sighting. The key is sighting ID plus frame number.

Uploading identical file content again is rejected. Reprocessing replaces a job's sightings in one transaction and removes vehicles with none left.

PostgreSQL uses an ignored .env and named volume. The test schema platereader_test and .local/test-data are separate from public records and data/uploads. Do not delete or recreate the volume to retry a job.


## Version 4

Additive only. `sightings.path` (jsonb, `[frame,x1,y1,x2,y2]` rows, null when unknown), `dataset_images`, `dataset_boxes`, and indexes `by_job_time` and `boxes_by_image`.
