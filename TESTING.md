# Validation on the installed machine

Run from the project root with Edge installed, Docker Desktop running, nothing on ports 8010 or 8011 and no active processing. Tests use the platereader_test schema. Never point them at the library.

```powershell
docker compose up -d --wait db
$py = '.\.venv\Scripts\python.exe'
.\.venv\Scripts\ruff.exe check .
.\.venv\Scripts\ruff.exe format --check .
& $py -m pytest -q test_app.py
Push-Location frontend
.\node_modules\.bin\prettier.cmd --check . "!dist"
npm.cmd test
npm.cmd run build
Pop-Location
& $py browser_check.py --upload
& $py qa.py
```

## Last results (2026-12-28 and 2026-12-29)

- Ruff lint and format, Prettier, TypeScript and the production build passed.
- 25 backend and 10 frontend tests passed.
- `browser_check.py --upload`: rejected and duplicate files, two uploads, playback, a saved review, deleting a recording.
- `qa.py`: every page at 1440 and 390 px wide without horizontal overflow; totals checked against the API; paging, CSV, evidence ZIP contents, timeline seeking, zoom and frame stepping; table sorting, sighting preview, grid view, full-width timeline, section tabs holding still on Review, dark theme, removed controls absent; a second pass with the content security policy enforced reported no errors. The other checks bypass that policy because the test tool needs to evaluate strings.
- Screenshots were reviewed by eye with a blur injected by the test; they stay in `.local/evidence/`.
- Database stopped while running: API and health returned 503; after restart the API answered within about 1 s and the worker was running again.
- Clean start through `start.ps1` succeeded.
- Schema change applied twice to a restored copy of the library with identical record counts and checksum before and after.

Not tested: a fresh machine, concurrent users, a large library, power loss during a commit, long stress runs, screen readers, browsers other than Edge.
