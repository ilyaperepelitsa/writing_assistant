#!/usr/bin/env bash
set -euo pipefail

SCRIPT_PATH="$(readlink -f "${BASH_SOURCE[0]}")"
ROOT="$(cd "$(dirname "$SCRIPT_PATH")/.." && pwd)"
TAURI_DIR="$ROOT/apps/desktop/src-tauri"
APP_ID="writing-assistant-shell"
APP_WM_CLASS="Writing-assistant-shell"
DESKTOP_ID="writing-assistant.desktop"
RAW_BIN="$TAURI_DIR/target/release/writing-assistant-shell"
RES_DIR="$TAURI_DIR/resources"
ICON_FILE="$HOME/.local/share/icons/hicolor/128x128/apps/$APP_ID.png"

find_appimage() {
  find "$TAURI_DIR/target/release/bundle/appimage" -maxdepth 1 -type f -name "*.AppImage" -print -quit 2>/dev/null || true
}

run_app() {
  if command -v writing-assistant-shell >/dev/null 2>&1; then
    exec writing-assistant-shell "$@"
  fi
  if [[ -x "$RAW_BIN" && -d "$RES_DIR" ]]; then
    exec env WRITING_ASSISTANT_SIDECAR_DIR="$RES_DIR" "$RAW_BIN" "$@"
  fi
  local appimage
  appimage="$(find_appimage)"
  if [[ -n "$appimage" && -x "$appimage" ]]; then
    "$appimage" "$@" && exit 0
    exec "$appimage" --appimage-extract-and-run "$@"
  fi
  echo "No native binary found. Build first with: npm run desktop:build" >&2
  exit 1
}

write_desktop_entry() {
  local link="$1"
  cat <<EOF
[Desktop Entry]
Type=Application
Version=1.0
Name=Writing Assistant
GenericName=Structured Writing Assistant
Comment=NLP-assisted drafting with local rewrite control.
Exec=$link run
Icon=$ICON_FILE
Terminal=false
Categories=Office;
Keywords=writing;assistant;draft;rewrite;markdown;
StartupNotify=true
StartupWMClass=$APP_WM_CLASS
EOF
}

install_icons() {
  local icons="$HOME/.local/share/icons/hicolor"
  mkdir -p \
    "$icons/32x32/apps" \
    "$icons/128x128/apps" \
    "$icons/256x256/apps" \
    "$icons/256x256@2/apps"
  install -m 0644 "$TAURI_DIR/icons/32x32.png" "$icons/32x32/apps/$APP_ID.png"
  install -m 0644 "$TAURI_DIR/icons/128x128.png" "$icons/128x128/apps/$APP_ID.png"
  install -m 0644 "$TAURI_DIR/icons/128x128@2x.png" "$icons/256x256/apps/$APP_ID.png"
  install -m 0644 "$TAURI_DIR/icons/128x128@2x.png" "$icons/256x256@2/apps/$APP_ID.png"
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q "$icons" >/dev/null 2>&1 || true
}

set_gnome_favorite() {
  local action="$1"
  command -v gsettings >/dev/null 2>&1 || return 0
  gsettings get org.gnome.shell favorite-apps >/dev/null 2>&1 || return 0
  local current
  current="$(gsettings get org.gnome.shell favorite-apps)"
  local updated
  updated="$(
    FAVORITE_APPS="$current" FAVORITE_DESKTOP_ID="$DESKTOP_ID" FAVORITE_ACTION="$action" python3 - <<'PY'
import ast
import os

desktop_id = os.environ["FAVORITE_DESKTOP_ID"]
action = os.environ["FAVORITE_ACTION"]
try:
    favorites = list(ast.literal_eval(os.environ["FAVORITE_APPS"]))
except (SyntaxError, ValueError):
    favorites = []

if action == "add" and desktop_id not in favorites:
    favorites.append(desktop_id)
elif action == "remove":
    favorites = [item for item in favorites if item != desktop_id]

print("[" + ", ".join(repr(item) for item in favorites) + "]")
PY
  )"
  gsettings set org.gnome.shell favorite-apps "$updated" >/dev/null 2>&1 || true
}

install_launcher() {
  local apps="$HOME/.local/share/applications"
  local bin="$HOME/.local/bin"
  local link="$bin/writing-assistant"
  local desktop="$apps/$DESKTOP_ID"
  mkdir -p "$apps" "$bin"
  ln -sfn "$SCRIPT_PATH" "$link"
  install_icons
  write_desktop_entry "$link" > "$desktop"
  chmod +x "$desktop" 2>/dev/null || true
  command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$apps" >/dev/null 2>&1 || true
  set_gnome_favorite add
  echo "installed $desktop"
}

uninstall_launcher() {
  local icons="$HOME/.local/share/icons/hicolor"
  rm -f \
    "$HOME/.local/bin/writing-assistant" \
    "$HOME/.local/share/applications/$DESKTOP_ID" \
    "$icons/32x32/apps/$APP_ID.png" \
    "$icons/128x128/apps/$APP_ID.png" \
    "$icons/256x256/apps/$APP_ID.png" \
    "$icons/256x256@2/apps/$APP_ID.png"
  command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -q "$icons" >/dev/null 2>&1 || true
  set_gnome_favorite remove
}

case "${1:-run}" in
  run) shift || true; run_app "$@" ;;
  install) install_launcher ;;
  desktop-entry) write_desktop_entry "$HOME/.local/bin/writing-assistant" ;;
  uninstall) uninstall_launcher ;;
  *) echo "usage: $0 {run|install|uninstall}" >&2; exit 2 ;;
esac
