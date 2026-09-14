#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RES_DIR="$ROOT/apps/desktop/src-tauri/resources"
API_BIN="$RES_DIR/writing-assistant-api"
NODE_BIN="$RES_DIR/node"
NEXT_DIR="$RES_DIR/next-standalone"

pick_ports() {
  python3 - <<'PY'
import socket

api = socket.socket()
ui = socket.socket()
api.bind(("127.0.0.1", 0))
ui.bind(("127.0.0.1", 0))
print(api.getsockname()[1], ui.getsockname()[1])
api.close()
ui.close()
PY
}

if [[ -n "${WRITING_ASSISTANT_SMOKE_API_PORT:-}" && -n "${WRITING_ASSISTANT_SMOKE_UI_PORT:-}" ]]; then
  API_PORT="$WRITING_ASSISTANT_SMOKE_API_PORT"
  UI_PORT="$WRITING_ASSISTANT_SMOKE_UI_PORT"
else
  read -r API_PORT UI_PORT < <(pick_ports)
fi
API_URL="http://127.0.0.1:$API_PORT"
UI_URL="http://127.0.0.1:$UI_PORT"

require_file() {
  if [[ ! -x "$1" ]]; then
    echo "missing executable: $1" >&2
    exit 1
  fi
}

require_free_port() {
  if ss -ltn "( sport = :$1 )" 2>/dev/null | grep -q LISTEN; then
    echo "port $1 is already in use" >&2
    exit 1
  fi
}

wait_for_url() {
  local url="$1"
  local name="$2"
  for _ in $(seq 1 80); do
    if curl -fsS "$url" >/dev/null 2>&1; then
      return 0
    fi
    if [[ -n "${api_pid:-}" ]] && ! kill -0 "$api_pid" 2>/dev/null; then
      echo "assistant API exited before $name was reachable" >&2
      sed -n '1,160p' "$api_log" >&2
      exit 1
    fi
    if [[ -n "${ui_pid:-}" ]] && ! kill -0 "$ui_pid" 2>/dev/null; then
      echo "packaged UI exited before $name was reachable" >&2
      sed -n '1,160p' "$ui_log" >&2
      exit 1
    fi
    sleep 0.25
  done
  echo "$name did not become reachable at $url" >&2
  sed -n '1,160p' "$api_log" >&2 || true
  sed -n '1,160p' "$ui_log" >&2 || true
  exit 1
}

require_file "$API_BIN"
require_file "$NODE_BIN"
[[ -f "$NEXT_DIR/server.js" ]] || { echo "missing packaged Next server" >&2; exit 1; }
require_free_port "$API_PORT"
require_free_port "$UI_PORT"

api_log="$(mktemp)"
ui_log="$(mktemp)"
data_dir="$(mktemp -d)"
runtime_cwd="$(mktemp -d)"
startup_token="smoke-$$-$RANDOM"
api_pid=""
ui_pid=""

cleanup() {
  [[ -n "$api_pid" ]] && kill -- "-$api_pid" >/dev/null 2>&1 || true
  [[ -n "$ui_pid" ]] && kill -- "-$ui_pid" >/dev/null 2>&1 || true
  sleep 0.2
  [[ -n "$api_pid" ]] && kill -KILL -- "-$api_pid" >/dev/null 2>&1 || true
  [[ -n "$ui_pid" ]] && kill -KILL -- "-$ui_pid" >/dev/null 2>&1 || true
  [[ -n "$api_pid" ]] && wait "$api_pid" >/dev/null 2>&1 || true
  [[ -n "$ui_pid" ]] && wait "$ui_pid" >/dev/null 2>&1 || true
  rm -f "$api_log" "$ui_log"
  rm -rf "$data_dir" "$runtime_cwd"
  [[ -n "${chrome_profile:-}" ]] && rm -rf "$chrome_profile"
  [[ -n "${dark_png:-}" ]] && rm -f "$dark_png"
}
trap cleanup EXIT

setsid bash -c '
  set -euo pipefail
  RUNTIME_CWD="$1"
  DATA_DIR="$2"
  API_BIN="$3"
  API_PORT="$4"
  cd "$RUNTIME_CWD"
  STARTUP_TOKEN="$5"
  exec env \
    WRITING_ASSISTANT_DATA_DIR="$DATA_DIR" \
    WRITING_ASSISTANT_STARTUP_TOKEN="$STARTUP_TOKEN" \
    "$API_BIN" --host 127.0.0.1 --port "$API_PORT"
' bash "$runtime_cwd" "$data_dir" "$API_BIN" "$API_PORT" "$startup_token" >"$api_log" 2>&1 &
api_pid="$!"

setsid bash -c '
  set -euo pipefail
  NEXT_DIR="$1"
  NODE_BIN="$2"
  API_URL="$3"
  UI_PORT="$4"
  cd "$NEXT_DIR"
  env \
    PORT="$UI_PORT" \
    HOSTNAME=127.0.0.1 \
    NEXT_PUBLIC_ASSISTANT_API_BASE="$API_URL" \
    "$NODE_BIN" "$NEXT_DIR/server.js"
' bash "$NEXT_DIR" "$NODE_BIN" "$API_URL" "$UI_PORT" >"$ui_log" 2>&1 &
ui_pid="$!"

wait_for_url "$API_URL/health" "assistant API"
wait_for_url "$UI_URL/" "packaged UI"

cors_headers="$(mktemp)"
curl -fsS -X OPTIONS \
  -H "Origin: $UI_URL" \
  -H "Access-Control-Request-Method: POST" \
  -D "$cors_headers" \
  -o /dev/null \
  "$API_URL/sessions"
grep -qi "^access-control-allow-origin: $UI_URL" "$cors_headers"
rm -f "$cors_headers"

python3 - "$API_URL" "$data_dir" "$runtime_cwd" "$startup_token" <<'PY'
import json
from pathlib import Path
import sys
import urllib.request

api_url = sys.argv[1]
data_dir = Path(sys.argv[2])
runtime_cwd = Path(sys.argv[3])
startup_token = sys.argv[4]


def post(path: str, payload: dict) -> dict:
    request = urllib.request.Request(
        f"{api_url}{path}",
        data=json.dumps(payload).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.loads(response.read().decode("utf-8"))


session = post(
    "/sessions",
    {
        "title": "Packaged runtime smoke",
        "source_markdown": "We need local control. Whole-draft iteration is too blunt.",
        "context": {
            "intent": "Confirm the packaged assistant can revise one local draft.",
            "target_paragraph_count": 1,
            "important_points": ["packaged runtime works"],
            "constraints": ["preserve untouched text"],
        },
        "content_plan": {"paragraphs": []},
    },
)
with urllib.request.urlopen(f"{api_url}/health", timeout=10) as response:
    health = json.loads(response.read().decode("utf-8"))
if health.get("startup_token") != startup_token:
    raise SystemExit("assistant API startup token did not match")
if not session.get("id") or not session.get("annotations"):
    raise SystemExit("session creation did not return annotations")

session = post(f"/sessions/{session['id']}/analyze", {"provider": "mock"})
selector = next(
    annotation["selector"]
    for annotation in session["annotations"]
    if annotation["selector"]["kind"] == "sentence"
)
rewrite = post(
    f"/sessions/{session['id']}/rewrite",
    {
        "session_id": session["id"],
        "expected_revision_id": session["revision_id"],
        "selector": selector,
        "instruction": "make this clearer",
        "provider": "mock",
    },
)
suggestion = rewrite["suggestion"]
updated = post(
    f"/sessions/{session['id']}/apply-rewrite",
    {
        "expected_revision_id": session["revision_id"],
        "suggestion_id": suggestion["id"],
    },
)
if updated["revision_id"] == session["revision_id"]:
    raise SystemExit("rewrite apply did not advance revision")
if "In practical terms" not in updated["source_markdown"]:
    raise SystemExit("rewrite replacement was not applied")
if not (data_dir / "sessions.json").exists():
    raise SystemExit("session data was not written to the configured data dir")
if (runtime_cwd / ".data" / "sessions.json").exists():
    raise SystemExit("session data leaked into the process cwd")
PY

curl -fsS "$UI_URL/" | grep -q "Writing Assistant"

chrome_bin="$(command -v google-chrome || command -v chromium || true)"
if [[ -n "$chrome_bin" ]]; then
  chrome_profile="$(mktemp -d)"
  dark_png="$(mktemp --suffix=.png)"
  dark_url="$UI_URL/?theme=dark&demo=1&api=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$API_URL")"
  "$chrome_bin" \
    --headless=new \
    --disable-gpu \
    --no-sandbox \
    --virtual-time-budget=7000 \
    --user-data-dir="$chrome_profile" \
    --window-size=1280,900 \
    --screenshot="$dark_png" \
    "$dark_url" >/dev/null 2>&1
  highlight_count="$("$chrome_bin" \
    --headless=new \
    --disable-gpu \
    --no-sandbox \
    --virtual-time-budget=7000 \
    --user-data-dir="$chrome_profile" \
    --dump-dom \
    "$dark_url" 2>/dev/null | grep -c 'class="annotated"' || true)"
  if [[ "$highlight_count" -lt 1 ]]; then
    echo "dark UI did not render annotated text highlights" >&2
    exit 1
  fi
  python3 - "$dark_png" <<'PY'
from pathlib import Path
from PIL import Image
import sys

path = Path(sys.argv[1])
if not path.exists() or path.stat().st_size == 0:
    raise SystemExit("dark theme screenshot was not created")
img = Image.open(path).convert("RGB")
pixels = list(img.resize((64, 45)).getdata())
avg = sum((r + g + b) / 3 for r, g, b in pixels) / len(pixels)
if avg > 120:
    raise SystemExit(f"dark theme screenshot is too bright: average luminance {avg:.1f}")
blue_pixels = sum(1 for r, g, b in pixels if b > r + 18 and b > g + 8)
red_pixels = sum(1 for r, g, b in pixels if r > g + 18 and r > b + 8)
if blue_pixels + red_pixels < 8:
    raise SystemExit("dark theme screenshot does not show annotation highlight color")
PY
  python3 - "$UI_URL" "$API_URL" "$chrome_bin" <<'PY'
import re
import sys
from urllib.parse import quote

from playwright.sync_api import expect, sync_playwright

ui_url = sys.argv[1]
api_url = sys.argv[2]
chrome_bin = sys.argv[3]
point_text = "dock favorite icon stays visible"
url = f"{ui_url}/?theme=dark&api={quote(api_url, safe='')}"

with sync_playwright() as playwright:
    browser = playwright.chromium.launch(
        executable_path=chrome_bin,
        headless=True,
        args=["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"],
    )
    page = browser.new_page(viewport={"width": 1280, "height": 900})
    page.goto(url, wait_until="networkidle")

    page.get_by_test_id("style-help-button").hover()
    expect(page.get_by_test_id("style-tooltip")).to_contain_text("Proposal", timeout=5000)

    page.get_by_test_id("font-size-slider").evaluate(
        """(el) => {
            const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
            setter.call(el, '22');
            el.dispatchEvent(new Event('input', { bubbles: true }));
        }"""
    )
    font_size = page.get_by_test_id("rendered-doc").evaluate("(el) => getComputedStyle(el).fontSize")
    if font_size != "22px":
        raise SystemExit(f"font size slider did not update rendered document: {font_size}")

    page.get_by_test_id("add-paragraph-button").click()
    expect(page.get_by_text("Paragraph 4")).to_be_visible(timeout=5000)
    page.get_by_label("Paragraph 4 important point 1").fill(point_text)
    page.get_by_test_id("add-point-0").click()
    page.get_by_label("Paragraph 1 important point 2").fill("paragraph point chips are editable")

    page.get_by_test_id("analyze-button").click()
    expect(page.get_by_test_id("draft-editor")).to_have_value(re.compile(point_text), timeout=10000)

    highlighted = page.get_by_test_id("annotated-span").first
    expect(highlighted).to_be_visible(timeout=10000)
    highlighted.click()

    page.get_by_test_id("rewrite-instruction").fill("make this clearer")
    page.get_by_test_id("rewrite-button").click()
    expect(page.get_by_test_id("rewrite-suggestion")).to_contain_text(
        "In practical terms",
        timeout=10000,
    )

    page.get_by_test_id("apply-button").click()
    expect(page.get_by_test_id("draft-editor")).to_have_value(
        re.compile("In practical terms"),
        timeout=10000,
    )
    updated = page.get_by_test_id("draft-editor").input_value()
    if "In practical terms" not in updated:
        raise SystemExit("browser workflow did not modify the draft")
    if page.get_by_test_id("annotated-span").count() < 1:
        raise SystemExit("browser workflow lost text highlighting after rewrite apply")
    browser.close()
PY
fi
echo "packaged runtime smoke passed"
