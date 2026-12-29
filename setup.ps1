# Windows 11, Windows PowerShell 5.1 or PowerShell 7. Only project-local dependencies and generated secrets.
param([switch]$CpuOnly)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot
function Assert-Success { if ($LASTEXITCODE -ne 0) { throw "Setup command failed with exit code $LASTEXITCODE" } }
foreach ($tool in 'uv','npm.cmd','ffmpeg','ffprobe','docker','py') { Get-Command $tool | Out-Null }
if (!(Test-Path .venv\Scripts\python.exe)) {
  py -3.11 -m venv .venv
  Assert-Success
}
$py = '.\.venv\Scripts\python.exe'
New-Item -Force -ItemType Directory .local | Out-Null
if (!(Test-Path .env)) {
  $bytes = New-Object byte[] 32
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
  $password = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  "POSTGRES_PASSWORD=$password" | Set-Content -Encoding ascii .env
}
uv pip install --python $py --only-binary :all: --index-url https://download.pytorch.org/whl/cu128 torch==2.11.0+cu128 torchvision==0.26.0+cu128 --no-deps
Assert-Success
uv pip install --python $py --only-binary :all: -r requirements.lock.txt
Assert-Success
uv pip check --python $py
Assert-Success
if (!$CpuOnly) {
  uv pip install --python $py --only-binary :all: --target .local/gpu --no-deps onnxruntime-gpu==1.22.0
  Assert-Success
}
& $py -c "import hashlib;from vision import hub,MODEL;p=hub.download_model(MODEL);assert hashlib.sha256(p.read_bytes()).hexdigest()=='2b878b38d9aa07b6ddc3ea75c4ffcb39869bc5c218e0a14002f60ab2f7b0be9a','Unexpected detector digest'"
Assert-Success
npm.cmd --prefix frontend ci --ignore-scripts --no-fund --no-audit
Assert-Success
npm.cmd --prefix frontend run build
Assert-Success
Write-Host 'Local dependencies ready. Run .\start.ps1'

