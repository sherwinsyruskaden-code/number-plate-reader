# API

All routes are under `/api` on http://127.0.0.1:8010. Writes must come from the same origin. If `PLATEREADER_PASSWORD` is set, every request needs HTTP Basic authentication. Interactive schema: `/docs`.

| Method and path | Purpose |
|---|---|
| POST `/videos` | Upload one recording |
| GET `/jobs` | Library and queue |
| POST `/jobs/{id}/hold`, `/jobs/{id}/retry` | Hold a queued job; resume or retry |
| DELETE `/jobs/{id}` | Delete a recording and its records; body `{"confirm": "<exact file name>"}` |
| GET `/jobs/{id}/play`, `/original`, `/thumbnail` | Annotated video, uploaded video, still |
| GET `/jobs/{id}/tracks`, `/heatmap` | Tracks with positions and evidence; position points |
| GET `/sightings` | `q, status, video, vehicle, day, start, end, min_score, pending, sort, limit, offset`; total in `X-Total-Count` |
| GET `/sightings/{id}` | Evidence, candidates, rule checks, review history |
| GET `/sightings/{id}/image`, `/frames/{frame}` | Stored crop or frame; any read frame (`crop=true`) |
| GET `/sightings/{id}/quality` | Measured crop quality per read frame |
| POST `/sightings/{id}/review` | Record a manual decision |
| GET `/vehicles`, `/vehicles/{id}` | Directory; profile with conflicts and history |
| GET `/export/sightings?ids=1,2`, `/export/vehicles/{id}` | Evidence ZIP, at most 40 sightings |
| GET `/analytics`, `/summary`, `/evaluation`, `/health` | Aggregates, experiments, service state |
| GET, POST `/dataset`; PUT, DELETE `/dataset/{id}`; GET `/dataset/{id}/image`, `/dataset/export/yolo` | Annotation workspace |
