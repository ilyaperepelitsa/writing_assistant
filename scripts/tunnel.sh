#!/usr/bin/env bash
# The public address for ChatGPT's custom MCP server (plan 8.6, decision D-5): a cloudflared quick tunnel in
# front of the built server, both as systemd user units so they outlive the shell that started them.
#
#   scripts/tunnel.sh up        start the tunnel, then the server with the tunnel's host, check /health, print the URL
#   scripts/tunnel.sh host      print the tunnel's current URL; exit 1 if the server was started with another host
#   scripts/tunnel.sh down      stop both units
#   scripts/tunnel.sh --dry-run up   print the two systemd-run commands and start nothing
#
# A quick tunnel gets a new host name on every start. If the tunnel restarts by itself, `host` says so; the fix
# is `down`, `up`, and the new URL in ChatGPT. Anyone with the URL can reach the server (no sign-in, plan 4.11):
# only synthetic material goes through it, and `down` ends a session.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${WRITING_ASSISTANT_PORT:-8811}"
TUNNEL_UNIT="writing-assistant-tunnel"
SERVER_UNIT="writing-assistant-mcp"
CLOUDFLARED="${CLOUDFLARED:-$HOME/.local/bin/cloudflared}"
DEMO_DIR="${WRITING_ASSISTANT_DEMO_DIR:-$HOME/.local/share/writing-assistant-demo}"
HOST_PATTERN='https://[a-z0-9-]+\.trycloudflare\.com'

DRY=0
if [[ "${1:-}" == "--dry-run" ]]; then
  DRY=1
  shift
fi
COMMAND="${1:-}"

die() { printf 'tunnel.sh: %s\n' "$*" >&2; exit 1; }

# Every long-lived process has a restart policy and a positive swap cap (a global rule for launchers).
unit_command() {
  local name="$1"
  shift
  local words=(
    systemd-run --user "--unit=$name" --collect
    -p Restart=on-failure -p RestartSec=3
    -p MemoryMax=1G -p MemorySwapMax=1G
    -E "PATH=$PATH"
  )
  words+=("$@")
  printf '%q ' "${words[@]}"
  printf '\n'
}

tunnel_command() {
  unit_command "$TUNNEL_UNIT" "$CLOUDFLARED" tunnel --no-autoupdate --url "http://127.0.0.1:$PORT"
}

server_command() {
  local host="$1" python
  python="$(command -v python3)" || die "python3 is not on PATH"
  unit_command "$SERVER_UNIT" \
    -p "WorkingDirectory=$ROOT/services/assistant-api" \
    -E "WRITING_GRAPH_PUBLIC_HOST=$host" \
    -E "WRITING_ASSISTANT_DATA_DIR=$DEMO_DIR" \
    "$python" -m writing_graph_mcp.cli --port "$PORT"
}

active() { systemctl --user is-active --quiet "$1"; }

# The newest quick-tunnel URL in the journal of the tunnel unit's current invocation (a restart is a new
# invocation, and a new host name).
tunnel_url() {
  local invocation
  invocation="$(systemctl --user show "$TUNNEL_UNIT" -p InvocationID --value 2>/dev/null || true)"
  [[ -n "$invocation" ]] || return 1
  journalctl --user "_SYSTEMD_INVOCATION_ID=$invocation" -o cat --no-pager 2>/dev/null \
    | grep -Eo "$HOST_PATTERN" | tail -n 1
}

server_host() {
  systemctl --user show "$SERVER_UNIT" -p Environment --value 2>/dev/null \
    | tr ' ' '\n' | sed -n 's/^WRITING_GRAPH_PUBLIC_HOST=//p' | head -n 1
}

wait_for() { # <seconds> <description> <command...>
  local limit="$1" what="$2" i
  shift 2
  for ((i = 0; i < limit; i++)); do
    if "$@"; then return 0; fi
    sleep 1
  done
  die "$what did not happen within ${limit}s"
}

have_url() { [[ -n "$(tunnel_url)" ]]; }
health_ok() { curl -fsS -m 8 "https://$1/health" 2>/dev/null | grep -q '"ok": *true'; }

case "$COMMAND" in
  up)
    if ((DRY)); then
      tunnel_command
      server_command "<tunnel host>"
      exit 0
    fi
    [[ -x "$CLOUDFLARED" ]] || die "cloudflared is not at $CLOUDFLARED (plan 8.6: install it first)"
    [[ -f "$ROOT/services/assistant-api/writing_graph_mcp/static/board.html" ]] \
      || die "board.html is missing: run npm run build:widget first"
    if active "$TUNNEL_UNIT" && active "$SERVER_UNIT"; then
      echo "already up; the URL is below. Use 'down' to stop."
      exec "$0" host
    fi
    if active "$TUNNEL_UNIT" || active "$SERVER_UNIT"; then
      die "only one of the two units is running; run '$0 down' first"
    fi
    mkdir -p "$DEMO_DIR"
    eval "$(tunnel_command)" >/dev/null
    wait_for 30 "the tunnel printing its URL" have_url
    URL="$(tunnel_url)"
    HOST="${URL#https://}"
    eval "$(server_command "$HOST")" >/dev/null
    wait_for 30 "https://$HOST/health answering" health_ok "$HOST"
    echo "up. Paste this into ChatGPT (no authentication):"
    echo "$URL/mcp"
    ;;
  host)
    active "$TUNNEL_UNIT" || die "the tunnel is not running ('$0 up')"
    URL="$(tunnel_url)" || true
    [[ -n "$URL" ]] || die "no tunnel URL in the journal yet"
    echo "$URL/mcp"
    if active "$SERVER_UNIT" && [[ "$(server_host)" != "${URL#https://}" ]]; then
      echo "the server was started with host '$(server_host)', not '${URL#https://}': the tunnel restarted." >&2
      echo "run '$0 down', then '$0 up', and use the new URL in ChatGPT." >&2
      exit 1
    fi
    ;;
  down)
    systemctl --user stop "$SERVER_UNIT" "$TUNNEL_UNIT" 2>/dev/null || true
    systemctl --user reset-failed "$SERVER_UNIT" "$TUNNEL_UNIT" 2>/dev/null || true
    echo "down: $TUNNEL_UNIT and $SERVER_UNIT are stopped."
    ;;
  *)
    die "usage: $0 [--dry-run] up | host | down"
    ;;
esac
