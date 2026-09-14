#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WEB_DIR="$ROOT/apps/web"
API_DIR="$ROOT/services/assistant-api"
TAURI_DIR="$ROOT/apps/desktop/src-tauri"
RESOURCES_DIR="$TAURI_DIR/resources"

mkdir -p "$RESOURCES_DIR"

echo "==> Building Next standalone UI"
(
  cd "$WEB_DIR"
  NEXT_PUBLIC_ASSISTANT_API_BASE="${NEXT_PUBLIC_ASSISTANT_API_BASE:-http://127.0.0.1:8810}" npm run build
)

NEXT_OUT="$RESOURCES_DIR/next-standalone"
rm -rf "$NEXT_OUT"
mkdir -p "$NEXT_OUT"
cp -a "$WEB_DIR/.next/standalone/." "$NEXT_OUT/"
if [ -d "$WEB_DIR/.next/static" ]; then
  mkdir -p "$NEXT_OUT/apps/web/.next/static"
  cp -a "$WEB_DIR/.next/static/." "$NEXT_OUT/apps/web/.next/static/"
fi
if [ -d "$WEB_DIR/public" ]; then
  mkdir -p "$NEXT_OUT/apps/web/public"
  cp -a "$WEB_DIR/public/." "$NEXT_OUT/apps/web/public/"
fi
if [ -f "$NEXT_OUT/apps/web/server.js" ] && [ ! -f "$NEXT_OUT/server.js" ]; then
  cat > "$NEXT_OUT/server.js" <<'NODE'
require("./apps/web/server.js");
NODE
fi

echo "==> Freezing assistant API"
if ! command -v pyinstaller >/dev/null 2>&1; then
  echo "pyinstaller not found; install services/assistant-api[dev] before packaging" >&2
  exit 1
fi
(
  cd "$API_DIR"
  pyinstaller --noconfirm --clean --onefile \
    --name writing-assistant-api \
    --collect-all uvicorn \
    --collect-all fastapi \
    --collect-all pydantic \
    --collect-submodules assistant_api \
    assistant_api/cli.py
)
api_tmp="$RESOURCES_DIR/writing-assistant-api.tmp.$$"
cp "$API_DIR/dist/writing-assistant-api" "$api_tmp"
chmod +x "$api_tmp"
mv -f "$api_tmp" "$RESOURCES_DIR/writing-assistant-api"

echo "==> Bundling Node runtime"
if command -v node >/dev/null 2>&1; then
  NODE_SRC="$(command -v node)"
  if command -v readlink >/dev/null 2>&1; then
  NODE_SRC="$(readlink -f "$NODE_SRC" 2>/dev/null || echo "$NODE_SRC")"
  fi
  node_tmp="$RESOURCES_DIR/node.tmp.$$"
  cp "$NODE_SRC" "$node_tmp"
  chmod +x "$node_tmp"
  mv -f "$node_tmp" "$RESOURCES_DIR/node"
else
  echo "node not found; packaged UI will not boot" >&2
  exit 1
fi

echo "==> Sidecars assembled in $RESOURCES_DIR"
