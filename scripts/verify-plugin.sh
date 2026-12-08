#!/usr/bin/env bash
# The plugin's own check (07, S12): fast, stops at the first failure, no desktop build.
# npm run verify:plugin
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

step() { printf '\n== %s\n' "$1"; }

step "typecheck (widget workspace)"
npm --workspace apps/chatgpt-widget run typecheck

step "vitest (widget workspace)"
npm --workspace apps/chatgpt-widget test

step "build:widget"
npm run build:widget

step "contrast of the colour tokens"
python3 scripts/check-contrast.py

step "graph, server, package and tunnel tests, with board.html required"
WRITING_GRAPH_REQUIRE_BOARD=1 PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 \
  PYTHONPATH="$ROOT/services/assistant-api:$ROOT/services/assistant-api/tests" \
  python3 -m pytest -q --no-header -p no:cacheprovider -rs \
  services/assistant-api/tests/test_graph_*.py services/assistant-api/tests/test_mcp_server.py \
  services/assistant-api/tests/test_plugin_package.py services/assistant-api/tests/test_tunnel_script.py

step "the board in a real browser"
python3 scripts/check-widget.py

printf '\nverify:plugin OK\n'
