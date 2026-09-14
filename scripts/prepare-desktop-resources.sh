#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RESOURCES_DIR="$ROOT/apps/desktop/src-tauri/resources"

mkdir -p "$RESOURCES_DIR/next-standalone"
touch "$RESOURCES_DIR/next-standalone/.placeholder"
for binary in writing-assistant-api node; do
  if [[ ! -e "$RESOURCES_DIR/$binary" ]]; then
    printf '#!/usr/bin/env sh\nexit 0\n' > "$RESOURCES_DIR/$binary"
    chmod +x "$RESOURCES_DIR/$binary"
  fi
done
