# Review log

A code review was carried out on 2026-12-26; findings are in [the review report](../REVIEW_REPORT.md).

## Checklist applied to every change
- Meets the stated requirement IDs, verified by running it.
- One sighting per vehicle pass; no duplicates on retry.
- Uncertain readings are never linked to a vehicle or silently corrected.
- Upload validation, path safety, no shell interpolation.
- Memory stays bounded on long videos (no whole-video frame lists).
- Tests fail when the behaviour is broken.

## Entry format
`R-<n> | date | change | severity (blocker/major/minor) | finding (file:line) | status`

## Open items
See [limitations](../LIMITATIONS.md).
