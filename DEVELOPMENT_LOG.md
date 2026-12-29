# Number Plate Reader development log

## Audit and recovery
The original 49 research assets match their SHA-256 manifest. All 64 migrated files were present. Four setup documents and .gitignore differed from the originals as expected. No app code was present. Private origin verified. The isolated PyTorch 2.11.0+cu128 runtime squared a CUDA tensor on RTX 4060. No toolbox installation needed.

## Recognition
Implemented evidence-preserving normalization, format validation, repeated-frame consensus, conflict handling and spatial association. Only confirmed votes may link to a vehicle. Testing and detector integration in progress.

## Integration and results
- Verified private origin and normal feature-branch pushes. PostgreSQL 17 persisted a write and read. Detector and OCR loaded locally. Torch ran a CUDA tensor on the RTX 4060, and the separate ONNX GPU runtime loaded the pretrained model.
- The Gujarat candidate completed 12 epochs. It missed all four highway and Delhi probe frames. Retained the pretrained YOLOv9 model.
- Added queue, isolated worker, web APIs, SQL evidence storage, React dashboard and playback. First run split a highway pass into duplicate confirmed tracks. Added tile edge filtering, motion prediction, conservative registration checks, duplicate merge and tests. Archived first-pass artifacts under ignored .local/initial, then reprocessed only the three demo uploads.
- Corrected pooled advisory lock retention between workers. Separated QA schema and media. Ten backend and three frontend tests passed, plus Ruff, production build and real Edge upload and playback. Startup on 8010 verified.
- Three complete demo clips produced 48 retained sightings, 490 OCR reads and 11 linked registrations. No accuracy estimate is claimed. Remaining work is labelled benchmarking, improvement on distant plates and independent review.

## Review and hardening (2026-12-26)
Audited `e04deec` on `review/final-audit`. Kept a private dump of the original results before reprocessing. Measured OCR variants and both detectors, adopted only changes that improved measured results, rejected a replacement OCR model. Reworked the pipeline into analyse and render passes, fixed reliability and dashboard defects, expanded tests from 10 to 17 and reprocessed the three demo videos. Details in REVIEW_REPORT.md and MODEL_EVALUATION.md.

## Intelligence upgrade on upgrade/intelligence

- 0. Fetched main e04deec and preserved review 5880f7e on a local baseline branch. Review was separate from main. Fast-forwarded the new development branch to the review state. Saved a local PostgreSQL archive. Did not stage the separate pre-existing Number Plate Reader directory.
- 1–4. Reproduced detector comparisons, filtered 134 additional scenes, tested full-frame versus tiles and compared OCR variants using 538 stored boxes. No new training, packages or weight downloads. See MODEL_EVALUATION.md.
- 5–6. Added weak track continuation, stronger confirmation checks, per-character evidence, event-based identity correction and job revision checks. Preserved original footage and existing library records.
- 7–9. Rebuilt the dashboard, analytics and model views. Added batching, timeline, queue controls, timing, reporting, media rollback and startup migrations.
- 10–11. Tested the isolated database, malformed and duplicate uploads, evidence, optimistic conflicts, recovery, browser workflows and post-restart persistence. Fixed cropped previews and off-screen mobile navigation after visual inspection. Verified a decoded frame after seeking.
- 12. Updated run, test, architecture, limitations, evaluation and licence notes. Independent review of this branch is pending. Next research priority is a diverse, licensed, source-separated set of annotated plate tracks.

## Follow-up fixes (2026-12-28)

- One pass could be stored as two sightings because only confirmed fragments were joined. Fragments with the same registration within two seconds are now joined, without letting a weaker fragment undo a confirmation.
- Sighting filters and page are kept when opening a sighting and returning. Detail pages link to the next unreviewed sighting and remember the reviewer name.
- `evaluate_results.py` now scores the model's vote for manually reviewed sightings, not the correction.
- The single-recording page no longer shows a queue heading.
- Database backed up to `.local/pre-fixes-20261228.dump`. Stored records were not changed then. Later the same day they were backed up to `.local/pre-reprocess-20261228/` and reprocessed: 51 to 48 sightings, confirmed and exact counts unchanged.

## 2026-12-28: version 2

- New design system and dashboard; investigation workspace, review centre, analytics, AI lab, dataset and system pages.
- Schema version 4 (box positions, dataset tables); health, analytics, quality, heatmap, evidence export, deletion, annotation and optional password.
- Position backfill first matched tracks by frame number alone, which mixed up plates sharing a frame. Screenshot review exposed it; matching now requires the box, and positions were rebuilt.
- Frame crops are decoded once per sighting instead of once per request (about 1.5 s each on 4K before).
- Frame-selection experiment run; production behaviour unchanged.

## 2026-12-28: visual upgrade

- New visual system, collapsible sidebar, command palette, sighting preview, sortable tables, timeline zoom, grid view. Backend, models and database unchanged.
- Removed the image-labelling page and its browser check; the annotation API, tables and pytest coverage remain.
- Screenshot review found that privacy blur did not apply to the SVG labels over the video. They are now hidden while blurred, and `qa.py` checks it.

## 2026-12-28: studio layout

- Light theme with a dark option, top menu replacing the sidebar, timeline across the full width, 3D map of tracks, page fade removed.
- Timed on the stored library on this computer: first load 0.49 s, page changes 30 to 250 ms.

## 2026-12-29: Insights removed

- Removed the Analytics and AI lab pages from the dashboard. Endpoints and stored data unchanged.
- A road theme and 3D road replay were tried and reverted at the user's request.

## 2026-12-29: simplification at the owner's request

- Removed the command palette, keyboard shortcuts, privacy blur, 3D map, annotated-video switch, Full evidence buttons, video state filter, Sightings filters except registration and video, and the Overview panels for outcome, OCR scores, health, activity and processing time.
- Fixed the section tabs jumping between Sightings and Review: the page title beside them now has a fixed width and the scrollbar space is reserved.

## Review and navigation cleanup

- Removed the System page, the "Why this outcome" and per-read evidence panels, the confidence charts in the inspector and the unlink checkbox. The detection picture stays.
- Every candidate reading now has a Use button that fills the review form, scrolls to it and says so. An incomplete registration must be corrected before it can be saved.
- The API is unchanged; a sighting can no longer be unlinked from the dashboard.

## Aurora redesign

- Five complete frontends were built on separate branches (design/contact, design/aurora, design/swiss, design/console, design/stamped) and compared on the same library. Aurora became the main one.
- The detection picture dims and red brackets lock on to the stored plate position, then the crop is pulled out beside it. The position comes from the read whose padded box matches the stored crop.
- The 3D plate no longer opens the overview. It appears only when a registration is pressed.
- The backend and API are unchanged.

## Opening picture

- The "Latest recording" photo on Overview is replaced by a moving picture of the stored results. Each line is a sighting and each spark is one stored reading. Only readings that agree pass the lens, in the colour of the outcome. Pointing at a line shows its plate; pressing it opens the sighting.
- The placeholder logo and name are removed from the screen and the browser tab. Downloaded evidence reports still carry the name.
- Light theme: browsers with automatic dark mode were recolouring it. The dark panels are now part of the theme and the page opts out of recolouring.
- Fixed while testing: the picture ignored a pointer that was already resting on it when it loaded or refreshed.
