$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$model = Join-Path $root 'backend/models/published-yolov8s.onnx'
$partial = "$model.download"
$expected = '91dd7de7a110c61314ea19a958fcc85c7b3461cc6d60d87fefc08b41ac6e32c5'
$url = 'https://huggingface.co/peterhdd/pothole-detection-yolov8/resolve/da7747e/best.onnx'
if (Test-Path -LiteralPath $model) {
    if ((Get-FileHash -LiteralPath $model -Algorithm SHA256).Hash -ne $expected) { throw "Existing model checksum mismatch: $model" }
    Write-Output 'Demo model is already installed.'
    exit 0
}
try {
    Invoke-WebRequest -Uri $url -OutFile $partial
    if ((Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash -ne $expected) { throw 'Downloaded model checksum mismatch.' }
    Move-Item -LiteralPath $partial -Destination $model
} finally {
    if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial }
}
Write-Output 'Demo model installed.'
