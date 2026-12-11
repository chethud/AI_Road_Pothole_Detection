#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3.11 -m venv .venv
if [[ "$(uname -s)" == Linux ]]; then
  .venv/bin/python -m pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
fi
.venv/bin/python -m pip install -r backend/requirements.txt
npm ci
if [[ "${1:-}" == --demo ]]; then bash scripts/install-demo-model.sh; fi
