$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .venv\Scripts\python.exe) -or !(Test-Path .env)) { throw 'Run .\setup.ps1 first.' }
docker desktop start --timeout 180
if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop failed to start.' }
docker compose up -d --wait db
if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL failed to start.' }
Write-Host 'Open http://127.0.0.1:8010 in Edge. Press Ctrl+C to stop.'
& .\.venv\Scripts\python.exe launch.py
