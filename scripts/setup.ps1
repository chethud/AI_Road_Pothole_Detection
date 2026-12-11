param([switch]$Demo)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
python -m venv .venv
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$requirements = if ($Demo) { 'backend/requirements-demo.txt' } else { 'backend/requirements.txt' }
& .\.venv\Scripts\python.exe -m pip install -r $requirements
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm ci
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($Demo) { & (Join-Path $PSScriptRoot 'install-demo-model.ps1') }
