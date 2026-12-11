#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
model=backend/models/published-yolov8s.onnx
partial="$model.download"
url=https://huggingface.co/peterhdd/pothole-detection-yolov8/resolve/da7747e/best.onnx
verify() {
  .venv/bin/python - "$1" <<'PYTHON'
import hashlib
import sys
with open(sys.argv[1], "rb") as stream:
    digest=hashlib.file_digest(stream,"sha256").hexdigest()
if digest!="91dd7de7a110c61314ea19a958fcc85c7b3461cc6d60d87fefc08b41ac6e32c5":
    raise SystemExit("Model checksum mismatch")
PYTHON
}
if [[ -f "$model" ]]; then
  verify "$model"
  echo "Demo model is already installed."
  exit
fi
trap 'rm -f -- "$partial"' EXIT
curl --fail --location --silent --show-error "$url" -o "$partial"
verify "$partial"
mv -- "$partial" "$model"
echo "Demo model installed."
