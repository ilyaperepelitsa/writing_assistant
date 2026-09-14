#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

python3 - <<'PY'
import json
from pathlib import Path

root = Path.cwd()
config = json.loads((root / "apps/desktop/src-tauri/tauri.conf.json").read_text())
bundle = config["bundle"]

if bundle["targets"] != ["deb"]:
    raise SystemExit("desktop bundle target must be ['deb'] on Linux")

expected_icons = {
    "icons/32x32.png",
    "icons/128x128.png",
    "icons/128x128@2x.png",
    "icons/icon.ico",
}
if set(bundle["icon"]) != expected_icons:
    raise SystemExit("desktop bundle icon list is incomplete")

expected_resources = {
    "resources/next-standalone/**/*",
    "resources/writing-assistant-api",
    "resources/node",
}
if set(bundle["resources"]) != expected_resources:
    raise SystemExit("desktop bundle resources are incomplete")
PY

entry="$(bash scripts/launch-app.sh desktop-entry)"
icon_path="$HOME/.local/share/icons/hicolor/128x128/apps/writing-assistant-shell.png"
grep -qx "Icon=$icon_path" <<<"$entry"
grep -qx "StartupWMClass=Writing-assistant-shell" <<<"$entry"
grep -qx "Exec=$HOME/.local/bin/writing-assistant run" <<<"$entry"
[[ -s "$icon_path" ]]
grep -Fq 'require("./apps/web/server.js");' scripts/build-sidecars.sh
