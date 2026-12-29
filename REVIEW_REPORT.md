# Review report

Reviewed the implementation at commit `e04deec` by reading the code, running it and testing it. Changes are on `review/final-audit`.

## Assessment
A sound local prototype. The architecture, evidence storage and cautious linking rule were good and are preserved. Recognition quality was the weak point and remains the main limit. It is not ready for production or unattended decisions.

## Checked and found correct
- Stored results matched the documented counts (48 sightings, 11/33/4, 490 reads, 11 vehicles).
- Training figures matched the log. No exact train/validation duplicates, but the split is strongly correlated, so the score does not generalise.
- `.env`, data and weights were not tracked.

## Problems found and fixed

| Problem | Fix | Evidence |
|---|---|---|
| Signs and logos stored as uncertain registrations | Text needs a registration-like shape | junk 26 → 12 |
| OCR could output non-plate characters; two-row and tightly cropped plates read poorly | Restricted characters, adaptive row split, trim retry, detection fallback | exact reads 14 → 17 of 22; crop exact 54.0% → 62.2% |
| Video overlay showed provisional raw text that differed from stored results | Analyse first, then draw final voted labels and status colours | Edge screenshots |
| OCR used mostly the earliest frames of a vehicle | Keep the 18 best crops per track | confirmed 10 → 11 |
| Reprocessing a video could duplicate or leave stale rows and media | Atomic replace; staged media | test |
| Same recording uploaded twice doubled history | Rejected with 409 | test and Edge |
| Search failed on spaces or lower case | Normalised query | test and Edge |
| Search box lost focus on every keystroke | Keep rows while reloading | Edge |
| Dashboard showed nothing during a database outage: each poll cancelled the last before it failed | Poll after the previous reply; readable 503 | outage test |
| Worker stopped when PostgreSQL restarted | Reconnects and requeues | outage test |
| No explanation of why a plate was not confirmed | Detector score, format validity and decision reason shown separately | Edge |
| `setup.ps1` needed PowerShell 7, which this machine lacks | Compatible with 5.1 | changed lines run |
| Unused `alembic` dependency | Removed | pip check |

Also added favicon and small layout fixes.

## Deliberately unchanged
Pretrained detector, vote thresholds, tiling rule, database schema, single worker. No retraining: there was no suitably licensed, varied data, and more training on the Gujarat set would not address the measured weakness.

## Evidence
See [MODEL_EVALUATION.md](MODEL_EVALUATION.md) and [TESTING.md](TESTING.md). What remains is in [LIMITATIONS.md](LIMITATIONS.md).
