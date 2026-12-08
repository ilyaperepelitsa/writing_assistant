"""S18: `scripts/tunnel.sh` (plan 8.6).

The script starts long-lived units, so no test may start one. `systemd-run`, `systemctl`, `journalctl` and
`curl` are replaced by stubs that write their arguments to a log; the real run is the S18 tunnel check.
"""

from __future__ import annotations

import os
import re
import stat
import subprocess
from pathlib import Path

import pytest

SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "tunnel.sh"

STUBS = {
    "systemd-run": 'echo "systemd-run $*" >> "$STUB_LOG"\n',
    "curl": 'echo "curl $*" >> "$STUB_LOG"\necho \'{"ok": true}\'\n',
    "journalctl": 'echo "journalctl $*" >> "$STUB_LOG"\nprintf "%s\\n" "$STUB_JOURNAL"\n',
    "systemctl": (
        'echo "systemctl $*" >> "$STUB_LOG"\n'
        'case "$*" in\n'
        '  *is-active*) [ "$STUB_ACTIVE" = 1 ] ;;\n'
        '  *"show writing-assistant-tunnel"*) echo "$STUB_INVOCATION" ;;\n'
        '  *"show writing-assistant-mcp"*) echo "$STUB_ENVIRONMENT" ;;\n'
        "esac\n"
    ),
}


@pytest.fixture
def sandbox(tmp_path):
    bin_dir = tmp_path / "bin"
    bin_dir.mkdir()
    for name, body in STUBS.items():
        path = bin_dir / name
        path.write_text("#!/bin/sh\n" + body)
        path.chmod(path.stat().st_mode | stat.S_IXUSR)
    log = tmp_path / "calls.log"
    log.touch()

    def run(*args: str, **env: str) -> tuple[subprocess.CompletedProcess[str], list[str]]:
        full = {
            **os.environ,
            "PATH": f"{bin_dir}{os.pathsep}{os.environ['PATH']}",
            "STUB_LOG": str(log),
            "STUB_ACTIVE": "1",
            "STUB_INVOCATION": "abc123",
            "STUB_JOURNAL": "",
            "STUB_ENVIRONMENT": "",
            "HOME": str(tmp_path),
            **env,
        }
        done = subprocess.run(
            ["bash", str(SCRIPT), *args], env=full, capture_output=True, text=True, timeout=60
        )
        return done, log.read_text().splitlines()

    return run


def test_the_script_is_executable_and_parses():
    assert os.access(SCRIPT, os.X_OK)
    assert subprocess.run(["bash", "-n", str(SCRIPT)]).returncode == 0


def test_dry_run_prints_the_two_systemd_run_commands_and_starts_nothing(sandbox):
    done, calls = sandbox("--dry-run", "up")
    assert done.returncode == 0, done.stderr
    lines = [ln for ln in done.stdout.splitlines() if ln.strip()]
    assert len(lines) == 2 and all(ln.startswith("systemd-run --user ") for ln in lines), lines
    tunnel, server = lines
    assert "--unit=writing-assistant-tunnel" in tunnel and "cloudflared tunnel" in tunnel
    assert "--url http://127.0.0.1:8811" in tunnel
    assert (
        "--unit=writing-assistant-mcp" in server and "writing_graph_mcp.cli --port 8811" in server
    )
    assert "WRITING_GRAPH_PUBLIC_HOST=" in server and "WRITING_ASSISTANT_DATA_DIR=" in server
    for line in lines:
        assert "Restart=on-failure" in line
        assert re.search(r"MemorySwapMax=[1-9]\d*[KMGT]?\b", line), (
            "a positive swap cap on every unit"
        )
        assert re.search(r"-E PATH=\S+", line), (
            "the user manager has its own PATH; pass the shell's"
        )
        assert "nohup" not in line and not line.rstrip().endswith("&")
    # Nothing was started, stopped, or asked of the network.
    assert calls == [], calls


def test_the_server_is_not_started_in_dev_mode(sandbox):
    done, _ = sandbox("--dry-run", "up")
    assert "WRITING_GRAPH_DEV" not in done.stdout


def test_an_unknown_command_says_how_to_use_it(sandbox):
    done, calls = sandbox("sideways")
    assert done.returncode != 0 and "usage:" in done.stderr
    assert calls == []


def test_down_stops_both_units(sandbox):
    done, calls = sandbox("down")
    assert done.returncode == 0, done.stderr
    stops = [c for c in calls if " stop " in c]
    assert len(stops) == 1
    assert "writing-assistant-mcp" in stops[0] and "writing-assistant-tunnel" in stops[0]
    assert not [c for c in calls if c.startswith("systemd-run")]


def test_host_prints_the_url_when_the_server_has_the_same_host(sandbox):
    done, _ = sandbox(
        "host",
        STUB_JOURNAL="INF |  https://quiet-river-1234.trycloudflare.com  |",
        STUB_ENVIRONMENT="PATH=/x WRITING_GRAPH_PUBLIC_HOST=quiet-river-1234.trycloudflare.com",
    )
    assert done.returncode == 0, done.stderr
    assert done.stdout.strip() == "https://quiet-river-1234.trycloudflare.com/mcp"


def test_host_says_so_and_exits_1_when_the_tunnel_has_a_new_host(sandbox):
    done, _ = sandbox(
        "host",
        STUB_JOURNAL="INF |  https://new-host-5678.trycloudflare.com  |",
        STUB_ENVIRONMENT="WRITING_GRAPH_PUBLIC_HOST=old-host-1234.trycloudflare.com",
    )
    assert done.returncode == 1
    assert done.stdout.strip() == "https://new-host-5678.trycloudflare.com/mcp"
    assert "old-host-1234.trycloudflare.com" in done.stderr and "restarted" in done.stderr


def test_host_takes_the_newest_url_of_the_current_invocation(sandbox):
    done, calls = sandbox(
        "host",
        STUB_JOURNAL="https://first-0001.trycloudflare.com\nlater lines\nhttps://second-0002.trycloudflare.com",
        STUB_ENVIRONMENT="WRITING_GRAPH_PUBLIC_HOST=second-0002.trycloudflare.com",
    )
    assert done.returncode == 0, done.stderr
    assert done.stdout.strip() == "https://second-0002.trycloudflare.com/mcp"
    assert any("_SYSTEMD_INVOCATION_ID=abc123" in c for c in calls), "reads this run's journal only"


def test_host_with_no_tunnel_running_is_an_error(sandbox):
    done, _ = sandbox("host", STUB_ACTIVE="0")
    assert done.returncode == 1 and "not running" in done.stderr
