CREATE TABLE IF NOT EXISTS videos (
 id uuid PRIMARY KEY, name text NOT NULL, sha256 text NOT NULL, bytes bigint NOT NULL,
 width int NOT NULL, height int NOT NULL, fps float NOT NULL, seconds float NOT NULL,
 created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS jobs (
 id uuid PRIMARY KEY REFERENCES videos, status text NOT NULL DEFAULT 'queued'
 CHECK(status IN ('queued','processing','done','failed','held')), progress float DEFAULT 0 CHECK(progress BETWEEN 0 AND 1),
 error text, model text, finished timestamptz
);
CREATE TABLE IF NOT EXISTS vehicles (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, plate text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS sightings (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, job_id uuid REFERENCES jobs NOT NULL,
 vehicle_id bigint REFERENCES vehicles, track integer NOT NULL, plate text,
 status text NOT NULL CHECK(status IN ('unreadable','uncertain','confirmed')),
 confidence float, agree int NOT NULL, first_ms int NOT NULL, last_ms int NOT NULL, sample text NOT NULL,
 CHECK((vehicle_id IS NOT NULL)=(status='confirmed')), UNIQUE(job_id,track)
);
CREATE INDEX IF NOT EXISTS by_vehicle ON sightings(vehicle_id);
CREATE INDEX IF NOT EXISTS by_status ON sightings(status);
CREATE TABLE IF NOT EXISTS plate_reads (
 sighting_id bigint REFERENCES sightings ON DELETE CASCADE, frame int, raw text NOT NULL,
 ocr float NOT NULL, detector float NOT NULL, box int[] NOT NULL, PRIMARY KEY(sighting_id,frame)
);
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS started timestamptz;
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS revision integer NOT NULL DEFAULT 0;
ALTER TABLE sightings ADD COLUMN IF NOT EXISTS reviewed boolean NOT NULL DEFAULT false;
ALTER TABLE plate_reads ADD COLUMN IF NOT EXISTS glyphs double precision[];
CREATE INDEX IF NOT EXISTS by_upload_hash ON videos(sha256);
CREATE INDEX IF NOT EXISTS by_status_time ON jobs(status,id);
CREATE TABLE IF NOT EXISTS review_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 sighting_id bigint NOT NULL, job_id uuid NOT NULL, track integer NOT NULL,
 before_text text, after_text text, before_status text NOT NULL, after_status text NOT NULL,
 reviewer text NOT NULL, reason text NOT NULL, created timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS review_lookup ON review_events(sighting_id,id);
CREATE TABLE IF NOT EXISTS schema_history (version integer PRIMARY KEY, applied timestamptz DEFAULT now());
INSERT INTO schema_history(version) VALUES(2) ON CONFLICT DO NOTHING;
-- Version 4: investigation paths and the dataset workspace. Additive only.
ALTER TABLE sightings ADD COLUMN IF NOT EXISTS path jsonb;
CREATE TABLE IF NOT EXISTS dataset_images (
 id uuid PRIMARY KEY, name text NOT NULL, sha256 text NOT NULL UNIQUE, width int NOT NULL, height int NOT NULL,
 source text NOT NULL, licence text NOT NULL,
 split text NOT NULL DEFAULT 'unassigned' CHECK(split IN ('unassigned','train','val','test')),
 reviewed boolean NOT NULL DEFAULT false, created timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS dataset_boxes (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, image_id uuid NOT NULL REFERENCES dataset_images ON DELETE CASCADE,
 x int NOT NULL, y int NOT NULL, w int NOT NULL CHECK(w>0), h int NOT NULL CHECK(h>0), plate text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS by_job_time ON sightings(job_id,first_ms);
CREATE INDEX IF NOT EXISTS boxes_by_image ON dataset_boxes(image_id);
INSERT INTO schema_history(version) VALUES(4) ON CONFLICT DO NOTHING;
