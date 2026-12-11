param([switch]$Demo)
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)
if ($Demo) { npm run dev -- --demo } else { npm run dev }
exit $LASTEXITCODE
