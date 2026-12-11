#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
python3.11 -m venv .venv
requirements=backend/requirements.txt
if [[ "${1:-}" == --demo ]]; then requirements=backend/requirements-demo.txt; fi
.venv/bin/python -m pip install -r "$requirements"
npm ci
if [[ "${1:-}" == --demo ]]; then bash scripts/install-demo-model.sh; fi
