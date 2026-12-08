#!/usr/bin/env python3
"""Open the built board on the dev page in a real browser and check what a reader sees (05 5.13).

Starts the MCP server on a free port with WRITING_GRAPH_DEV=1 and a throwaway data directory,
seeds the email fixture, loads /dev/widget at 640 px in light and dark, asserts on the page's
text with text_content() (never inner_text()), saves a screenshot per theme under
.data/screenshots/, and fails on any console error or failed request.

The server is a child of this script and is stopped before it exits, so it does not outlive the
run; a systemd user unit is for processes that must survive the turn, and this one must not.

Usage: python3 scripts/check-widget.py [--keep-screenshots-dir DIR]
"""

from __future__ import annotations

import argparse
import json
import os
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = ROOT / "services/assistant-api"
FIXTURE = "email_atlas"
# (theme, width): the two shots the plan asks for, plus one narrow phone-width run of the
# container-query layout.
RUNS = (("light", 640), ("dark", 640), ("light", 360))

# What the plan says the email fixture shows at 640 px (07, S12 and 05 5.6).
EXPECTED_TEXT = [
    "Move the Atlas cutover to 28 January",
    "Email to Dana Okafor, VP Operations",
    "We should move the Atlas cutover from 14 January to 28 January.",
    "The billing data is not ready for a 14 January cutover.",
    "Cutting over on the original date would cost more than waiting.",
    "Customers will not notice the delay.",
    "Please approve the 28 January date.",
    "nothing yet",
    "83 words",
    "1 point has nothing behind it. 2 details are missing.",
    "Open editor",
    "Copy draft",
]


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def get(url: str) -> bytes:
    with urllib.request.urlopen(url, timeout=5) as response:
        return response.read()


def post_json(url: str, body: dict) -> dict:
    request = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        headers={"content-type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=10) as response:
        return json.load(response)


def wait_for_health(base: str, server: subprocess.Popen) -> None:
    deadline = time.monotonic() + 30
    while time.monotonic() < deadline:
        if server.poll() is not None:
            raise RuntimeError(
                f"the server exited early with status {server.returncode}"
            )
        try:
            if json.loads(get(f"{base}/health")).get("ok"):
                return
        except (urllib.error.URLError, ConnectionError, TimeoutError, ValueError):
            time.sleep(0.2)
    raise RuntimeError("the server did not answer /health within 30 s")


def check_theme(
    browser, base: str, session: str, theme: str, width: int, shots: Path
) -> tuple[list[str], int]:
    failures: list[str] = []
    problems: list[str] = []
    context = browser.new_context(viewport={"width": width, "height": 900})
    page = context.new_page()
    page.on(
        "console",
        lambda m: problems.append(f"console {m.type}: {m.text}")
        if m.type == "error"
        else None,
    )
    page.on("pageerror", lambda e: problems.append(f"page error: {e}"))
    page.on(
        "requestfailed",
        lambda r: problems.append(f"request failed: {r.url} {r.failure}"),
    )
    page.on(
        "response",
        lambda r: problems.append(f"HTTP {r.status}: {r.url}")
        if r.status >= 400
        else None,
    )

    page.goto(f"{base}/dev/widget?session={session}&theme={theme}")
    page.wait_for_selector(".wg-card", timeout=10000)
    text = page.locator("body").text_content() or ""
    checks = 0

    for expected in EXPECTED_TEXT:
        checks += 1
        if expected not in text:
            failures.append(f"{theme}: the page does not say {expected!r}")

    checks += 1
    rows = page.locator(".wg-row:not(.wg-row-ask)").count()
    if rows != 3:
        failures.append(f"{theme}: expected 3 point rows, found {rows}")

    checks += 1
    applied = page.evaluate("document.documentElement.dataset.theme")
    if applied != theme:
        failures.append(f"{theme}: data-theme is {applied!r}")

    checks += 1
    overflow = page.evaluate(
        "document.documentElement.scrollWidth - document.documentElement.clientWidth"
    )
    if overflow > 0:
        failures.append(
            f"{theme}: the page scrolls sideways by {overflow}px at {width}px"
        )

    checks += 1
    labels = page.locator(".wg-marks[role=img]").evaluate_all(
        "els => els.map(e => e.getAttribute('aria-label'))"
    )
    if len(labels) != 4 or not all(labels):
        failures.append(
            f"{theme}: expected 4 labelled support maps (3 points and the ask), got {labels}"
        )

    checks += 1
    target = page.evaluate(
        "Math.min(...[...document.querySelectorAll('button')].map(b => b.getBoundingClientRect().height))"
    )
    if target < 44:
        failures.append(f"{theme}: a button is {target}px high; the minimum is 44")

    page.screenshot(path=str(shots / f"s12-inline-{theme}-{width}.png"), full_page=True)
    context.close()

    checks += 1
    for problem in problems:
        failures.append(f"{theme}: {problem}")
    return failures, checks


def main() -> int:
    argparse.ArgumentParser(description=__doc__).parse_args()
    from playwright.sync_api import sync_playwright

    shots = ROOT / ".data/screenshots"
    shots.mkdir(parents=True, exist_ok=True)
    port = free_port()
    base = f"http://127.0.0.1:{port}"

    with tempfile.TemporaryDirectory(prefix="wg-check-widget-") as data_dir:
        env = {
            **os.environ,
            "WRITING_GRAPH_DEV": "1",
            "WRITING_GRAPH_DATA_DIR": data_dir,
            "PYTHONPATH": str(API),
        }
        server = subprocess.Popen(
            [sys.executable, "-m", "writing_graph_mcp.cli", "--port", str(port)],
            cwd=API,
            env=env,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.PIPE,
            text=True,
        )
        try:
            wait_for_health(base, server)
            session = post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"]
            failures: list[str] = []
            total = 0
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch()
                for theme, width in RUNS:
                    found, count = check_theme(
                        browser, base, session, theme, width, shots
                    )
                    failures += found
                    total += count
                browser.close()
        except Exception as error:  # noqa: BLE001 - report any setup failure with the server's stderr
            stderr = (
                server.stderr.read()
                if server.poll() is not None and server.stderr
                else ""
            )
            print(f"check-widget: could not run: {error}\n{stderr}", file=sys.stderr)
            return 2
        finally:
            server.terminate()
            try:
                server.wait(timeout=10)
            except subprocess.TimeoutExpired:
                server.kill()
                server.wait()

    if failures:
        print(f"check-widget FAILED: {len(failures)} of {total} checks")
        for line in failures:
            print(f"  {line}")
        return 1
    print(f"check-widget OK: {total} checks, {len(RUNS)} screenshots in {shots}")
    for theme, width in RUNS:
        print(f"  {shots / f's12-inline-{theme}-{width}.png'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
