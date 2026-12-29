# Only close the hidden review instance launched from this checkout.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
if (!(Test-Path .local/launch.pid)) { throw 'No saved review instance. Use Ctrl+C for foreground launches.' }
$target = [int](Get-Content .local/launch.pid)
$process = Get-CimInstance Win32_Process -Filter "ProcessId=$target"
if (!$process -or $process.Name -notin 'pwsh.exe','powershell.exe' -or !$process.CommandLine.Contains("$PSScriptRoot\start.ps1")) { throw 'Review instance is no longer running. Nothing stopped.' }
$jobs = Invoke-RestMethod http://127.0.0.1:8010/api/jobs -TimeoutSec 5
if ($jobs | Where-Object { $_.status -in 'queued','processing' }) { throw 'Wait for pending uploads to finish.' }
$child=Get-CimInstance Win32_Process -Filter "ParentProcessId=$target"
if (!($child | Where-Object { $_.ExecutablePath -eq "$PSScriptRoot\.venv\Scripts\python.exe" -and $_.CommandLine -match 'launch\.py' })) { throw 'Launcher mismatch. Nothing stopped.' }
taskkill.exe /PID $target /T /F
if ($LASTEXITCODE -ne 0) { throw 'Review instance did not stop normally.' }
Write-Host 'Review server closed. PostgreSQL is still available. Run docker compose stop db if desired.'
