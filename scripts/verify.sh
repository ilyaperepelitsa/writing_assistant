#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

python3 scripts/export_contracts.py --check
python3 scripts/generate-icons.py --check
bash scripts/verify-desktop-assets.sh
npm run typecheck
npm test
npm run build:web
PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONPATH="$ROOT/services/assistant-api" python3 -m pytest services/assistant-api/tests
bash scripts/build-sidecars.sh
npm run smoke:packaged
cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml
