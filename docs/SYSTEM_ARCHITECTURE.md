# Implemented architecture

start.ps1 starts Docker Desktop and the Compose database, then launch.py serves FastAPI and the Vite production build at 127.0.0.1:8010. A supervised Python process runs worker.py separately. SQLAlchemy connects through psycopg to a persistent PostgreSQL 17 volume on loopback.

1. api.py receives multipart recordings, limits request size, checks extension, probes file format and duration via local FFprobe and stores a UUID-named file in data/uploads. The API inserts video and job together. No camera or remote URL input.
2. One PostgreSQL advisory lock per schema limits workers. The worker requeues interrupted jobs, claims the oldest queued job with a row lock and reports progress. Failed work remains retryable.
3. vision.py detects plates on a complete frame and four overlapping tiles above 1920 pixels. recognition.py groups by geometry and motion, keeps independent reads, and only links confirmed text. This lightweight tracker replaces the proposed ByteTrack dependency. Crossing vehicles and prolonged occlusion can still split or mix tracks.
4. pipeline.py works in two passes. Analyse: detect on about nine frames per second, group into tracks, keep the 18 best crops of each and read them when the track ends, then vote and merge. Render: decode again and stream the final labels and status colours to FFmpeg as muted H.264 (long edge up to 1600 pixels). The clearest crop and frame supporting the result are saved. Source offsets assume a constant frame rate.
5. A single transaction writes sightings and reads, upserts exact plate matches, then marks the job done. It replaces earlier rows for that job. If PostgreSQL is unavailable the API returns 503 and the worker reconnects and requeues. Generated media lives in data/outputs/<video UUID>/. No static access to the data directory. Only known media endpoints serve files.
6. frontend/main.tsx uses a same-origin API and hash navigation. It polls 2 seconds after each reply, uses upload progress events and supports ranged playback. Lists target a small local library. No authentication, distributed queue or cloud services.

