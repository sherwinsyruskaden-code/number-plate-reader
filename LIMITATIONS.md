# Limitations

## Recognition
- Half of the certain plates in the demo videos (11 of 22) are not confirmed. Distant, blurred, angled and stylised plates are the main failures.
- Frames of one plate are not independent evidence. A consistently misread glyph can be confirmed.
- Format validation accepts any well-formed registration; it cannot tell a real one from a misread one.
- OCR scores are not calibrated probabilities.
- The OCR recipe was selected on the data used to report it.
- Signs and logos are sometimes detected. They normally end as uncertain or unreadable.
- Grouping uses geometry and motion. Occlusion or crossing vehicles can split or mix tracks.
- Vehicle linking is by exact text. It does not prove two sightings are the same physical vehicle.

## Application
- One user, loopback only. The optional password is HTTP Basic without TLS. Do not expose it on a network.
- Exports are not redacted. Retention is a preview with manual deletion; nothing is removed automatically. Backups and exports you made are not deleted with a recording.
- Sightings are paged by the server, but the review queue, vehicle list and CSV export load everything. Tested with 48 sightings only.
- Startup migrations are forward-only. Back up before switching branches. Manual decisions are self-attributed and do not redraw existing annotations. Glyph scores and job timings are unavailable on historical jobs.
- Recorded MP4/AVI only, up to 500 MB, 5 minutes and 4K. Annotated output has no audio and assumes a constant frame rate.
- One worker. On this machine 54 s of video took about 200 s with the detector on the GPU and OCR on the CPU.
- Box positions for older records come from a second detection pass; a few sightings show boxes only on frames that were read.
- Quality flags are fixed thresholds on size, blur, brightness, contrast and edge contact. Perspective angle and occlusion are not measured.
- The heatmap uses the first frame as background, which misleads for a moving camera.
- The annotation API (no dashboard page) handles boxes and text only; it does not check that a stated licence is true.
- A fresh installation on a second machine has not been tested. `setup.ps1` was parsed and its changed lines run, not executed in full.

## Licensing and data
- Ultralytics is AGPL-3.0. psycopg is LGPL-3.0. Check the FFmpeg build's licence, detector weights and every dataset licence before distributing anything.
- The historical unlicensed crop set was excluded from the new evaluation.
- Footage, crops and screenshots contain real registrations. Keep them private; the dashboard has no blur, so cover them before showing anyone.
- Stored results keep the grouping and evidence of the run that produced them. Some reads, such as two-row or retried ones, have no glyph scores. `reprocess.py` rebuilds them and replaces the existing sightings.
