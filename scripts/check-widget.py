#!/usr/bin/env python3
"""Open the built board on the dev page in a real browser and check what a reader sees (05 5.13).

Starts the MCP server on a free port with WRITING_GRAPH_DEV=1 and a throwaway data directory,
seeds the email fixture and loads /dev/widget:
  - inline at 640 px in light and dark, and at 360 px (the card of S12);
  - full screen at 1280 by 800 in light and dark, at 1000 (medium) and at 390 (narrow), where it
    checks the structure pane of S13, then edits, fills a gap and moves a point on a fresh session;
  - full screen with a host whose colours are unreadable, to see the board put its own back.
It asserts on the page's text with text_content() (never inner_text()), saves a screenshot per
run under .data/screenshots/, and fails on any console error or failed request.

The server is a child of this script and is stopped before it exits, so it does not outlive the
run; a systemd user unit is for processes that must survive the turn, and this one must not.

Usage: python3 scripts/check-widget.py [--keep-screenshots-dir DIR]
"""

from __future__ import annotations

import argparse
import json
import os
import re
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
# (theme, width, height) of the full-screen board. 1280 is wide, 1000 medium, 390 narrow (05 5.6).
BOARD_RUNS = (
    ("light", 1280, 800),
    ("dark", 1280, 800),
    ("light", 1000, 800),
    ("light", 390, 800),
)
WIDE = 1180  # the container query: three columns from here up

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


SETTLED = """() => Promise.all(document.getAnimations()
    .filter(a => a.effect && a.effect.getComputedTiming().endTime !== Infinity)
    .map(a => a.finished.catch(() => null)))"""


def new_page(browser, width: int, height: int):
    """A page that records every console error, page error and failed or refused request."""
    problems: list[str] = []
    context = browser.new_context(viewport={"width": width, "height": height})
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

    take = page.screenshot

    def settled_screenshot(**options):
        """A picture of the state the page settles in, not of a colour half-way through a transition."""
        page.evaluate(SETTLED)
        return take(**options)

    page.screenshot = settled_screenshot
    return context, page, problems


def check_theme(
    browser, base: str, session: str, theme: str, width: int, shots: Path
) -> tuple[list[str], int]:
    failures: list[str] = []
    context, page, problems = new_page(browser, width, 900)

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


class Tally:
    """Counts every assertion and keeps the failures, each tagged with the run it came from."""

    def __init__(self, tag: str) -> None:
        self.tag = tag
        self.checks = 0
        self.failures: list[str] = []

    def check(self, ok: bool, message: str) -> bool:
        self.checks += 1
        if not ok:
            self.failures.append(f"{self.tag}: {message}")
        return bool(ok)

    def settles(self, page, expression: str, message: str, timeout: int = 5000) -> bool:
        """True once `expression` is truthy in the page; the failure says what never happened."""
        from playwright.sync_api import TimeoutError as PlaywrightTimeout

        try:
            page.wait_for_function(expression, timeout=timeout)
            return self.check(True, message)
        except PlaywrightTimeout:
            return self.check(False, f"never happened: {message}")


BOARD_TEXT = [
    "Move the Atlas cutover to 28 January",
    "Email to Dana Okafor, VP Operations",
    "We should move the Atlas cutover from 14 January to 28 January.",
    "The billing data is not ready for a 14 January cutover.",
    "Cutting over on the original date would cost more than waiting.",
    "Customers will not notice the delay.",
    "Please approve the 28 January date.",
    "Opening paragraph",
    "Paragraph 2 of 5",
    "Paragraph 3 of 5",
    "Paragraph 4 of 5",
    "Closing paragraph",
    "cost of delay",
    "What would two more weeks cost?",
    "deadline",
    "By when do you need an answer?",
    "Nothing backs this yet.",
]

POINT_IDS = (
    "[...document.querySelectorAll('[data-wg-point]')].map(e => e.dataset.wgPoint)"
)


def check_board(
    browser, base: str, theme: str, width: int, height: int, shots: Path
) -> tuple[list[str], int, list[Path]]:
    """The full-screen structure pane, on a fresh session so each run starts from the fixture."""
    tally = Tally(f"board {theme} {width}")
    taken: list[Path] = []
    wide = width >= WIDE
    context, page, problems = new_page(browser, width, height)
    url = f"{base}/dev/widget?theme={theme}&display=fullscreen&session="

    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"])
    page.wait_for_selector(".wg-board", timeout=10000)
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)
    text = page.locator("body").text_content() or ""
    for expected in BOARD_TEXT:
        tally.check(expected in text, f"the board does not say {expected!r}")

    ids = page.evaluate(POINT_IDS)
    tally.check(len(ids) == 3, f"expected 3 point rows, found {ids}")
    tally.check(
        page.evaluate("document.documentElement.dataset.theme") == theme,
        "data-theme is not applied",
    )
    tally.check(
        page.evaluate("document.documentElement.dataset.wgSafe") is None,
        "the board fell back to its own colours although the host's were readable",
    )
    tally.check(
        page.locator("[data-lane], [data-wg-requirement]").count() == 0,
        "the email board has a requirement lane; only a graph with requirements gets one",
    )

    # Three thread rails, one colour each; the main point and the ask have none (05 5.6).
    rails = page.evaluate(
        """[...document.querySelectorAll('.wg-spine-row > .wg-rail')]
            .map(e => getComputedStyle(e).backgroundColor)"""
    )
    drawn = [c for c in rails if c != "rgba(0, 0, 0, 0)"]
    tally.check(
        len(rails) == 5 and len(drawn) == 3 and len(set(drawn)) == 3,
        f"expected 5 rows with 3 differently coloured rails, got {rails}",
    )

    # Chips say where they are from; the sockets say what is missing.
    tally.check(
        page.locator(".wg-chip-from", has_text="From Cutover notes").count() >= 2,
        'expected at least two chips reading "From Cutover notes"',
    )
    labels = page.locator(".wg-socket-label").all_text_contents()
    tally.check(
        "cost of delay" in labels and "deadline" in labels,
        f"expected sockets for cost of delay and deadline, got {labels}",
    )

    # Layout is CSS only: three columns wide, "Because" under "You say" medium, one pane narrow.
    first = f'[data-wg-point="{ids[0]}"]'
    say = page.locator(f"{first} .wg-say").bounding_box()
    because = page.locator(f"{first} .wg-because").bounding_box()
    board = page.locator(".wg-pane-board").bounding_box()
    draft = page.locator(".wg-pane-draft").bounding_box()
    if wide:
        tally.check(
            because["x"] >= say["x"] + say["width"] - 1
            and abs(because["y"] - say["y"]) < 8,
            f"Because is not beside You say: say {say}, because {because}",
        )
        tally.check(
            draft is not None and draft["x"] >= board["x"] + board["width"] - 1,
            "the draft pane is not beside the board",
        )
        tally.check(
            draft is not None and draft["width"] >= 380,
            f"the draft pane is {draft and draft['width']}px wide; the minimum is 380",
        )
    elif width >= 860:
        tally.check(
            because["y"] >= say["y"] + say["height"] - 1,
            f"Because is not under You say: say {say}, because {because}",
        )
        tally.check(
            draft is not None and draft["x"] >= board["x"] + board["width"] - 1,
            "the draft pane is not beside the board",
        )
    else:
        tally.check(
            draft is None, "the draft pane shows beside the board at narrow width"
        )
        tally.check(
            page.locator(".wg-switch").is_visible(),
            "the Structure and Draft switch is not shown at narrow width",
        )

    tally.check(
        page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        )
        <= 0,
        "the page scrolls sideways",
    )
    inner = page.evaluate(
        """[...document.querySelectorAll('.wg-pane')]
            .filter(e => e.scrollWidth > e.clientWidth).map(e => e.className)"""
    )
    tally.check(not inner, f"a pane scrolls sideways: {inner}")
    smallest = page.evaluate(
        """Math.min(...[...document.querySelectorAll('button, [role=menuitem], textarea')]
            .map(e => e.getBoundingClientRect().height).filter(h => h > 0))"""
    )
    tally.check(smallest >= 44, f"a control is {smallest}px high; the minimum is 44")

    shot = shots / f"s13-board-{theme}-{width}.png"
    page.screenshot(path=str(shot), full_page=False)
    taken.append(shot)

    if wide:
        taken += mutate(page, tally, base, url, theme, width, shots)
        taken += loop(page, tally, base, url, theme, width, shots)
    else:
        taken += sheet(page, tally, base, url, theme, width, shots)
    taken += popovers(page, tally, base, url, theme, width, shots)
    taken += e3(page, tally, base, url, theme, width, shots)

    context.close()
    for problem in problems:
        tally.check(False, problem)
    tally.check(not problems, "the page logged errors")
    return tally.failures, tally.checks, taken


def mutate(
    page, tally: Tally, base: str, url: str, theme: str, width: int, shots: Path
):
    """Edit, fill a gap, move: the loop of 4.10 as far as S13 draws it, on a session of its own."""
    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"])
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)
    a1, a2, a3 = page.evaluate(POINT_IDS)
    row = lambda i: f'[data-wg-point="{i}"]'  # noqa: E731

    # Reword A1: the new text shows and its paragraph is marked out of date.
    reworded = "The billing data will not be ready for a 14 January cutover."
    tally.check(
        page.locator(f"{row(a1)} .wg-dot").count() == 0,
        "the first point is marked out of date before anything was edited",
    )
    page.locator(f'{row(a1)} [data-wg-focus="{a1}"]').click()
    page.keyboard.press("Control+A")
    page.keyboard.type(reworded)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        f"""document.querySelector('[data-wg-point="{a1}"] .wg-text')?.textContent
            .includes({json.dumps(reworded)})
            && document.querySelector('[data-wg-point="{a1}"] .wg-dot')""",
        "A1 shows its new text and the out-of-date mark",
    )
    tally.check(
        page.locator(f"{row(a1)} .wg-dot").get_attribute("aria-label")
        == "Changed since the draft was written",
        "the out-of-date mark has no label",
    )
    tally.check(
        page.evaluate(f"document.activeElement?.dataset.wgFocus === {json.dumps(a1)}"),
        "focus did not return to the edited text",
    )

    # An empty field is not saved and says why, at the field.
    page.locator(f'{row(a3)} [data-wg-focus="{a3}"]').click()
    page.keyboard.press("Control+A")
    page.keyboard.press("Delete")
    page.keyboard.press("Enter")
    tally.settles(
        page,
        f"document.querySelector('[data-wg-point=\"{a3}\"] .wg-field-error')",
        "an empty edit says why it was not saved",
    )
    page.keyboard.press("Escape")

    # Answer the deadline: the socket becomes a chip marked "You said this".
    socket = page.locator(".wg-socket", has_text="deadline").locator("textarea")
    socket.click()
    page.keyboard.type("Friday 16 January")
    page.keyboard.press("Enter")
    tally.settles(
        page,
        """[...document.querySelectorAll('.wg-chip-from')]
            .some(e => e.textContent.includes('You said this'))
            && ![...document.querySelectorAll('.wg-socket-label')]
                .some(e => e.textContent === 'deadline')""",
        'typing into the deadline socket makes a chip marked "You said this"',
    )
    tally.check(
        "Friday 16 January" in (page.locator(".wg-pane-board").text_content() or ""),
        "the answer to the deadline is not on the board",
    )

    # Tall enough that the whole board is in the picture: the first point's mark, the new chip.
    shot = shots / f"s13-board-edited-{theme}-{width}.png"
    page.set_viewport_size({"width": width, "height": 1500})
    page.evaluate("document.fonts.ready.then(() => null)")
    page.screenshot(path=str(shot), full_page=False)
    page.set_viewport_size({"width": width, "height": 800})

    # Move A1 down with the row menu, then back up from the keyboard.
    before = page.evaluate(POINT_IDS)
    page.locator(f'[data-wg-menu="{a1}"]').click()
    page.get_by_role("menuitem", name="Move down").click()
    tally.settles(
        page,
        f"{POINT_IDS}.join() === {json.dumps(','.join([a2, a1, a3]))}",
        f"Move down puts A1 second (was {before})",
    )
    tally.check(
        "Paragraph 3 of 5"
        in (page.locator(f"{row(a1)} .wg-gutter-becomes").text_content() or ""),
        "the moved point's paragraph number did not follow",
    )
    page.locator(f'{row(a1)} [data-wg-focus="{a1}"]').focus()
    page.keyboard.press("Alt+ArrowUp")
    tally.settles(
        page,
        f"{POINT_IDS}.join() === {json.dumps(','.join([a1, a2, a3]))}",
        "Alt+ArrowUp puts A1 back first",
    )
    return [shot]


# What the plan's E2 loop says (06 6.3): paragraph 2 after A1 is reworded, and the words of the
# paragraphs that must not move.
A1_E2 = "On 4 December, 11 of 38 merchant accounts failed the reconciliation test."
P_A_E2 = (
    "The billing data is not ready for a 14 January cutover. On 4 December, 11 of 38 merchant "
    "accounts failed the reconciliation test. The vendor's ledger fix ships on 9 January."
)
MAIN_POINT = "We should move the Atlas cutover from 14 January to 28 January."
P_C = "Customers will not notice the delay."
DEADLINE_ANSWER = (
    "I need your answer by Friday 18 December so we can rebook the vendor."
)
P_ASK_FILLED = "Please approve the 28 January date. " + DEADLINE_ANSWER
OUT_OF_DATE = "Out of date. Update draft to rewrite this paragraph."
# The body paragraphs by their label in the draft; 6.3 numbers them 1 to 5 and calls the second "A".
PARAGRAPHS = {
    1: "Paragraph 1 of 5",
    2: "Paragraph 2 of 5",
    3: "Paragraph 3 of 5",
    4: "Paragraph 4 of 5",
    5: "Paragraph 5 of 5",
}
# Boxes that must not move while the draft is written and updated (05 5.7, 5.13 step 7).
STILL = {
    "top bar": ".wg-topbar",
    "primary button": "[data-wg-update]",
    "draft header": "[data-wg-draft-head]",
    "board pane": ".wg-pane-board",
    "draft pane": ".wg-pane-draft",
}


def para(page, number: int):
    return page.locator(f'[data-wg-paragraph][aria-label="{PARAGRAPHS[number]}"]')


def para_text(page, number: int) -> str:
    return para(page, number).locator("[data-wg-text]").text_content() or ""


def boxes(page) -> dict:
    return {name: page.locator(sel).bounding_box() for name, sel in STILL.items()}


# The plan draws a hollow bar with a 1.5 px outline (05 5.9). Chromium snaps a border to whole
# device pixels, so at the harness's device pixel ratio of 1 the computed width is 1px.
HOLLOW_BORDER = "1px"


def check_rhythm(
    page, tally: Tally, bars: int, hollow: int, words: str, scale_max: int
) -> None:
    """The rhythm strip (05 5.9): a bar per sentence, as tall as the sentence is long on the scale,
    6 px wide with 2 px between bars and 8 px between paragraphs, 44 px high, hollow outside the band."""
    got = page.evaluate(
        """[...document.querySelectorAll('[data-wg-rhythm-bar]')].map(e => {
            const r = e.getBoundingClientRect();
            const bar = e.querySelector('.wg-rhythm-bar');
            const b = bar.getBoundingClientRect();
            const s = getComputedStyle(bar);
            return {
                words: parseInt(e.getAttribute('aria-label')),
                hollow: e.hasAttribute('data-hollow'),
                x: r.x, width: r.width, height: b.height, top: b.top, bottom: b.bottom,
                paragraph: e.closest('[data-wg-rhythm-group]').getAttribute('data-wg-rhythm-group'),
                background: s.backgroundColor, border: s.borderTopWidth,
            };
        })"""
    )
    tally.check(len(got) == bars, f"the strip has {len(got)} bars, not {bars}")
    tally.check(
        sum(1 for bar in got if bar["hollow"]) == hollow,
        f"the strip has {sum(1 for bar in got if bar['hollow'])} hollow bars, not {hollow}",
    )
    tally.check(
        (page.locator(".wg-rhythm-words").text_content() or "") == words,
        f"the strip says {page.locator('.wg-rhythm-words').text_content()!r}, not {words!r}",
    )
    strip_box = page.locator(".wg-rhythm-strip").bounding_box()
    tally.check(
        strip_box is not None and abs(strip_box["height"] - 44) < 0.6,
        f"the strip is not 44 px high: {strip_box}",
    )
    for bar in got:
        tally.check(
            abs(bar["height"] - bar["words"] / scale_max * 44) < 0.6
            and abs(bar["width"] - 6) < 0.1,
            f"a bar of {bar['words']} words is {bar['width']} wide and {bar['height']} high "
            f"(scale {scale_max}, strip 44)",
        )
        tally.check(
            abs(bar["bottom"] - (strip_box["y"] + 44)) < 1.5,
            f"a bar does not stand on the strip's floor: {bar}",
        )
        tally.check(
            (bar["border"] == HOLLOW_BORDER and bar["background"] == "rgba(0, 0, 0, 0)")
            == bar["hollow"],
            f"a bar's drawing and its state differ: {bar}",
        )
    for left, right in zip(got, got[1:]):
        step = right["x"] - (left["x"] + left["width"])
        same = left["paragraph"] == right["paragraph"]
        tally.check(
            abs(step - (2 if same else 8)) < 0.1,
            f"the gap between two bars is {step}, not {2 if same else 8}",
        )


def loop(page, tally: Tally, base: str, url: str, theme: str, width: int, shots: Path):
    """The E2 loop on the draft pane, then the trace, then a gap filled and the draft updated
    again (05 5.13 steps 5 to 7), on a session of its own.

    The sentences and the placeholder pills in the draft are `span role="button"`, not `button`:
    a real inline button lays out as one box and will not wrap across lines, which breaks a
    sentence that is longer than the line. Targets inside a line of text are exempt from the 44 px
    minimum (WCAG 2.5.8, the inline exception), so the 44 px check of check_board looks at
    `button` elements and this one counts the spans, to keep the exemption visible.
    """
    taken: list[Path] = []
    held: list = []
    sent: list[str] = []
    hold = {"on": False}

    def route(r) -> None:
        body = r.request.post_data or ""
        if '"update_draft"' in body:
            sent.append(body)
            if hold["on"]:
                held.append(r)
                return
        r.continue_()

    page.route("**/mcp", route)
    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"])
    page.wait_for_selector("[data-wg-paragraph]", timeout=10000)
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)

    # The draft as E1 wrote it: seven blocks, five of them body paragraphs, in order.
    tally.check(
        page.locator("[data-wg-paragraph]").count() == 7,
        f"expected 7 draft blocks, found {page.locator('[data-wg-paragraph]').count()}",
    )
    before = {n: para_text(page, n) for n in PARAGRAPHS}
    tally.check(before[1] == MAIN_POINT, f"paragraph 1 reads {before[1]!r}")
    tally.check(before[4] == P_C, f"paragraph 4 reads {before[4]!r}")
    tally.check(
        "11 of 38" in before[2] and "[missing" not in before[2],
        f"paragraph 2 reads {before[2]!r}",
    )
    update = page.locator("[data-wg-update]")
    tally.check(
        (update.text_content() or "").strip() == "Up to date"
        and update.get_attribute("aria-disabled") == "true",
        "the update button is not the disabled 'Up to date' on a draft in sync",
    )
    still = boxes(page)
    sentences = page.locator("[data-wg-sentence] .wg-sentence-hit").count()
    spans = page.locator("[data-wg-sentence] [role=button], [data-wg-pill]").count()
    tally.check(
        sentences >= 8 and spans >= sentences,
        f"expected a button for every sentence, found {sentences} sentences and {spans} spans",
    )

    # Underlines: each phrase a point backs is underlined in the colour of its paragraph's rail.
    links = page.evaluate(
        """[...document.querySelectorAll('.wg-link')].map(e => {
            const s = getComputedStyle(e);
            const p = getComputedStyle(e.closest('.wg-para'));
            return {
                line: s.textDecorationLine,
                colour: s.textDecorationColor,
                rail: p.borderLeftColor,
                thickness: s.textDecorationThickness,
            };
        })"""
    )
    tally.check(
        len(links) >= 3, f"expected underlined phrases in the draft, found {len(links)}"
    )
    for link in links:
        tally.check(
            "underline" in link["line"]
            and link["colour"] == link["rail"]
            and link["rail"] != "rgba(0, 0, 0, 0)",
            f"a backed phrase is not underlined in its thread's colour: {link}",
        )
    tally.check(
        len({link["colour"] for link in links}) >= 2,
        "the underlines are not in more than one thread colour",
    )
    shot = shots / f"s14-draft-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)

    # The rhythm strip (5.9): E1 has eight sentences of 6 to 15 words, all inside the band.
    check_rhythm(page, tally, 8, 0, "8 sentences, 6 to 15 words", 28)
    tally.check(
        (page.locator(".wg-length-left").text_content() or "") == "83 words"
        and page.locator(".wg-length-tick").count() == 0,
        "the length bar of E1 should read '83 words' with no tick",
    )

    # Reword A1, the piece of evidence under point A (E2 step 1).
    chip = page.locator("[data-wg-chip]", has_text="11 of 38")
    chip.locator(".wg-text").click()
    page.keyboard.press("Control+A")
    page.keyboard.type(A1_E2)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        """document.querySelector('[data-wg-update]')?.getAttribute('aria-label')
            === 'Update draft, 1 out of date'""",
        "the primary button reads 'Update draft' with the count 1",
    )
    tally.check(
        (update.text_content() or "").strip().startswith("Update draft")
        and update.get_attribute("aria-disabled") != "true",
        "the update button is not enabled after the edit",
    )
    notes = [
        (
            page.locator("[data-wg-paragraph]")
            .nth(i)
            .locator(".wg-para-note")
            .text_content()
            or ""
        )
        for i in range(7)
    ]
    tally.check(
        [n for n in notes if n.strip()] == [OUT_OF_DATE] and OUT_OF_DATE in notes[2],
        f"only paragraph 2 should say it is out of date, got {notes}",
    )
    tally.check(
        {n: para_text(page, n) for n in PARAGRAPHS} == before,
        "a paragraph changed before 'Update draft' was pressed",
    )
    tally.check(
        (page.locator(".wg-length-left").text_content() or "")
        == "83 words, 81 after update"
        and page.locator(".wg-length-tick").count() == 1,
        f"the length bar should read '83 words, 81 after update' with a tick: "
        f"{page.locator('.wg-length-left').text_content()!r}",
    )
    shot = shots / f"s14-edited-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)

    # Press it. While "Writing…" shows the boxes stay put and a second press is ignored.
    hold["on"] = True
    update.click()
    tally.settles(
        page,
        """document.querySelector('[data-wg-update]')?.textContent.trim() === 'Writing…'
            && document.querySelector('.wg-draft-body')?.hasAttribute('data-writing')""",
        "the button reads 'Writing…' and the draft body is marked while the draft is written",
    )
    writing = boxes(page)
    page.evaluate("document.querySelector('[data-wg-update]').click()")
    tally.check(
        len(sent) == 1, f"a second press sent another update_draft: {len(sent)} calls"
    )
    tally.check(writing == still, f"a box moved while writing: {still} then {writing}")
    shot = shots / f"s14-writing-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    hold["on"] = False
    for r in held:
        r.continue_()
    tally.settles(
        page,
        f"""document.querySelector('[data-wg-paragraph][aria-label="{PARAGRAPHS[2]}"] [data-wg-text]')
            ?.textContent === {json.dumps(P_A_E2)}""",
        "paragraph 2 equals the E2 string after the update",
    )
    after = {n: para_text(page, n) for n in PARAGRAPHS}
    tally.check(after[2] == P_A_E2, f"paragraph 2 reads {after[2]!r}")
    for n in (1, 3, 4, 5):
        tally.check(
            after[n] == before[n],
            f"paragraph {n} changed: {before[n]!r} then {after[n]!r}",
        )
    tally.settles(
        page,
        """document.querySelector('.wg-toast-region')?.textContent
            .includes('Draft updated. 1 paragraph rewritten, 4 unchanged.')""",
        "the toast reads 'Draft updated. 1 paragraph rewritten, 4 unchanged.'",
    )
    tally.check(
        (update.text_content() or "").strip() == "Up to date",
        "the button does not read 'Up to date' after the update",
    )
    tally.check(
        boxes(page) == still,
        f"a box moved after the update: {still} then {boxes(page)}",
    )
    tally.check(
        (page.locator(".wg-length-left").text_content() or "") == "81 words"
        and page.locator(".wg-length-tick").count() == 0,
        "after the update the length bar should read '81 words' with no tick",
    )
    shot = shots / f"s14-updated-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)

    # "Show changes" (E2): one removed run and one added run, in paragraph 2 only.
    changes = page.get_by_role("button", name="Show changes")
    tally.check(
        changes.get_attribute("aria-pressed") == "false"
        and page.locator("[data-wg-diff]").count() == 0,
        "the draft shows changes before 'Show changes' is pressed",
    )
    changes.click()
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-diff]').length === 2",
        "'Show changes' marks one removed run and one added run",
    )
    removed = (page.locator("[data-wg-diff=removed]").text_content() or "").strip()
    added = (page.locator("[data-wg-diff=added]").text_content() or "").strip()
    tally.check(
        removed
        == "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation."
        and added
        == "On 4 December, 11 of 38 merchant accounts failed the reconciliation test.",
        f"the changes read {removed!r} and {added!r}",
    )
    tally.check(
        page.locator(
            '[data-wg-paragraph][aria-label="%s"] [data-wg-diff]' % PARAGRAPHS[2]
        ).count()
        == 2,
        "the changes are not inside paragraph 2",
    )
    marks = page.evaluate(
        """(() => {
            const gone = getComputedStyle(document.querySelector('[data-wg-diff=removed]'));
            const came = getComputedStyle(document.querySelector('[data-wg-diff=added]'));
            const ink = getComputedStyle(document.querySelector('.wg-para-text')).color;
            return { removed: gone.textDecorationLine, colour: gone.color, added: came.textDecorationLine, ink };
        })()"""
    )
    tally.check(
        "line-through" in marks["removed"]
        and "underline" in marks["added"]
        and marks["colour"] != marks["ink"],
        f"removed words are not struck through and added words underlined: {marks}",
    )
    tally.check(boxes(page) == still, "a box moved when the changes were shown")
    shot = shots / f"s17-changes-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    changes.click()
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-diff]').length === 0",
        "'Show changes' pressed again takes the marks away",
    )
    tally.check(
        para_text(page, 2) == P_A_E2,
        "paragraph 2 reads differently once the changes are hidden",
    )

    # "Show words not in your graph": the plain writer adds none, and the line says so.
    added_words = page.get_by_role("button", name="Show words not in your graph")
    added_words.click()
    tally.settles(
        page,
        "document.querySelector('.wg-draft-status')?.textContent === 'Every word of this draft comes from your graph.'",
        "with no words added, the header says every word comes from the graph",
    )
    tally.check(
        page.locator("[data-wg-added]").count() == 0,
        "a word is marked as added in a plain draft",
    )
    added_words.click()
    tally.check(
        (page.locator(".wg-draft-status").text_content() or "") == "",
        "the status line still speaks after the added words are hidden",
    )

    # The strip answers to the pointer and the keyboard.
    strip = page.locator(".wg-rhythm-strip")
    slots = page.locator("[data-wg-rhythm-bar]")
    second = slots.nth(1).get_attribute("data-wg-rhythm-bar")
    slots.nth(1).hover()
    tally.settles(
        page,
        f"document.querySelector('[data-wg-sentence=\"{second}\"]')?.hasAttribute('data-peek')",
        "pointing at a bar marks its sentence in the draft",
    )
    page.locator(".wg-draft-head").hover()
    tally.settles(
        page,
        "!document.querySelector('[data-peek]')",
        "moving off the strip lets the sentence go",
    )
    strip.focus()
    page.keyboard.press("ArrowRight")
    page.keyboard.press("ArrowRight")
    third = slots.nth(2).get_attribute("data-wg-rhythm-bar")
    tally.settles(
        page,
        f"document.querySelector('[data-wg-sentence=\"{third}\"]')?.hasAttribute('data-peek')"
        f" && document.querySelector('.wg-rhythm-strip').getAttribute('aria-activedescendant') === 'wg-rhythm-{third}'",
        "the arrow keys move along the bars and mark their sentences",
    )
    page.keyboard.press("Enter")
    tally.settles(
        page,
        f"document.querySelector('[data-wg-sentence=\"{third}\"]')?.hasAttribute('data-selected')"
        f" && document.querySelector('[data-wg-rhythm-bar=\"{third}\"]')?.hasAttribute('data-selected')",
        "Enter on a bar selects its sentence, and the bar shows it is selected",
    )
    page.keyboard.press("Escape")
    tally.settles(
        page,
        "!document.querySelector('[data-wg-sentence][data-selected]')",
        "Escape clears the sentence the strip selected",
    )

    # Click the sentence with "11 of 38": the trace shows where it came from, from the board alone.
    page.locator(
        '[data-wg-sentence]:has-text("11 of 38") .wg-sentence-hit'
    ).first.click()
    page.wait_for_selector("[data-wg-trace]", timeout=5000)
    trace = page.locator("[data-wg-trace]").text_content() or ""
    for expected in (
        "11 of 38 merchant accounts still fail reconciliation",
        "Cutover notes",
        "Paragraph 2 of 5",
        "The billing data is not ready for a 14 January cutover.",
    ):
        tally.check(expected in trace, f"the trace does not say {expected!r}")
    tally.check(
        page.locator("[data-wg-sentence][data-selected]").count() == 1,
        "exactly one sentence should be selected",
    )
    tally.check(
        page.evaluate(
            "[...document.querySelectorAll('mark.wg-quoted[data-active]')].map(e => e.textContent)"
        )
        == ["11 of 38 merchant accounts still fail reconciliation"] * 2,
        "the quoted words are not marked both in the trace and in the source",
    )
    tally.check(
        still["draft pane"] == page.locator(".wg-pane-draft").bounding_box()
        and still["top bar"] == page.locator(".wg-topbar").bounding_box(),
        "the draft pane or the top bar moved when the trace opened",
    )
    drawer = page.locator("[data-wg-drawer]").bounding_box()
    board = page.locator(".wg-pane-board").bounding_box()
    tally.check(
        drawer is not None
        and abs(drawer["x"] - still["board pane"]["x"]) < 1
        and drawer["y"] >= board["y"] + board["height"] - 1,
        f"the drawer is not under the board: {drawer} and {board}",
    )
    tally.check(
        page.evaluate(
            "[...document.querySelectorAll('.wg-drawer')].every(e => e.scrollWidth <= e.clientWidth)"
        ),
        "the drawer scrolls sideways",
    )
    rail = page.evaluate(
        "getComputedStyle(document.querySelector('[data-wg-sentence][data-selected]')"
        ".closest('.wg-para')).borderLeftColor"
    )
    lines = page.evaluate(
        """[...document.querySelectorAll('[data-wg-traceline] path')]
            .map(e => getComputedStyle(e).stroke)"""
    )
    tally.check(
        len(lines) >= 2 and set(lines) == {rail},
        f"the trace line should reach the point and the evidence in the thread colour {rail}: {lines}",
    )
    shot = shots / f"s14-trace-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    page.keyboard.press("Escape")
    tally.settles(
        page,
        "!document.querySelector('[data-wg-trace]') && !document.querySelector('[data-wg-drawer]')",
        "Escape closes the trace",
    )

    # The sources button: every source with the quoted words marked.
    page.get_by_role("button", name="Sources").click()
    page.wait_for_selector("[data-wg-source]", timeout=5000)
    source = page.locator("[data-wg-source]").text_content() or ""
    tally.check(
        len(source) == 426, f"the source shows {len(source)} characters, not 426"
    )
    tally.check(
        page.locator("[data-wg-source] mark.wg-quoted").count() == 3,
        "the source does not mark its three quoted spans",
    )
    shot = shots / f"s14-sources-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    page.get_by_role("button", name="Sources").click()

    # Fill the deadline, from the pill in the draft; then update again: no pill says "deadline".
    pills = page.locator("[data-wg-pill]").all_text_contents()
    tally.check(
        sorted(pills) == ["cost of delay", "deadline"],
        f"expected two pills, found {pills}",
    )
    page.locator("[data-wg-pill]", has_text="deadline").click()
    tally.settles(
        page,
        """document.activeElement?.tagName === 'TEXTAREA'
            && document.activeElement.closest('[data-wg-gap]')?.textContent.includes('deadline')""",
        "a pill takes you to its gap on the board, with the field focused",
    )
    page.keyboard.type(DEADLINE_ANSWER)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        """[...document.querySelectorAll('[data-wg-update]')]
            .some(e => e.getAttribute('aria-label') === 'Update draft, 1 out of date')""",
        "filling the deadline marks the closing paragraph out of date",
    )
    page.locator("[data-wg-update]").click()
    tally.settles(
        page,
        "![...document.querySelectorAll('[data-wg-pill]')].some(e => e.textContent.includes('deadline'))"
        " && document.querySelector('[data-wg-update]')?.textContent.trim() === 'Up to date'",
        "after filling the deadline and updating, no pill reads 'deadline'",
    )
    tally.check(
        page.locator("[data-wg-pill]").all_text_contents() == ["cost of delay"],
        "the pill for cost of delay should be the only one left",
    )
    tally.check(
        para_text(page, 5) == P_ASK_FILLED,
        f"the closing paragraph reads {para_text(page, 5)!r}",
    )
    tally.check(len(sent) == 2, f"expected two update_draft calls, got {len(sent)}")
    tally.check(boxes(page) == still, f"a box moved after the second update: {still}")
    shot = shots / f"s14-deadline-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    page.unroute("**/mcp")
    return taken


def sheet(page, tally: Tally, base: str, url: str, theme: str, width: int, shots: Path):
    """Select a sentence where the panes are not side by side or the board is narrow: the trace
    must stay in view and the page must not scroll sideways (medium and narrow, 05 5.6)."""
    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"])
    page.wait_for_selector("[data-wg-paragraph]", state="attached", timeout=10000)
    if width < 860:
        page.get_by_role("button", name="Draft", exact=True).click()
        tally.settles(
            page,
            "!document.querySelector('.wg-pane-board') || !document.querySelector('.wg-pane-board').offsetParent",
            "the draft pane replaces the board at narrow width",
        )
    page.locator(
        '[data-wg-sentence]:has-text("11 of 38") .wg-sentence-hit'
    ).first.click()
    page.wait_for_selector("[data-wg-trace]", timeout=5000)
    page.wait_for_function(
        "document.querySelector('[data-wg-drawer] [data-wg-trace]')?.getBoundingClientRect().height > 0"
    )
    box = page.locator("[data-wg-drawer]").bounding_box()
    view = page.evaluate("({w: innerWidth, h: innerHeight})")
    tally.check(
        box is not None
        and box["x"] >= 0
        and box["x"] + box["width"] <= view["w"] + 1
        and box["y"] >= 0
        and box["y"] + box["height"] <= view["h"] + 1,
        f"the trace is not inside the screen: {box} in {view}",
    )
    text = page.locator("[data-wg-trace]").text_content() or ""
    tally.check(
        "11 of 38 merchant accounts still fail reconciliation" in text
        and "Cutover notes" in text,
        "the trace does not name the quote and its source",
    )
    tally.check(
        page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        )
        <= 0
        and page.evaluate(
            "[...document.querySelectorAll('.wg-drawer, .wg-pane')]"
            ".every(e => e.scrollWidth <= e.clientWidth)"
        ),
        "the trace made something scroll sideways",
    )
    lines = page.locator("[data-wg-traceline] path").count()
    if width >= 860:
        # Medium: the panes are side by side, so the line is drawn to the point and the evidence.
        tally.check(
            lines >= 2,
            f"expected a trace line to the board at {width}px, found {lines}",
        )
    else:
        tally.check(
            lines == 0 or not page.locator("[data-wg-traceline]").is_visible(),
            "a trace line is drawn although the panes are never side by side",
        )
    shot = shots / f"s14-trace-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    page.keyboard.press("Escape")
    tally.settles(
        page, "!document.querySelector('[data-wg-trace]')", "Escape closes the trace"
    )
    return [shot]


# The cover letter of 6.4 (S16): the job posting's three requirements beside the points.
LETTER = "cover_letter_halden"
LETTER_R1 = "5+ years building production data pipelines."
LETTER_R2 = "Hands-on experience with Spark and Airflow."
LETTER_R3 = "Experience leading a small team or mentoring engineers."
NO_POINT = "No point answers this yet."
LETTER_B4 = "I led a team of 6 engineers."
LETTER_B3 = "I mentored 4 junior engineers, and two were promoted to mid-level."
LETTER_C = "I already mentor the engineers around me."
# What 6.4 says paragraph 4 reads after C2: the new point, then the evidence moved under it.
LETTER_C2_PARAGRAPH = f"{LETTER_C} {LETTER_B3}"
# C3 (6.4): the writer lengthens B1; the new sentence is 28 words, past the band's 24.
LETTER_B1_OLD_START = "I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50"
LETTER_B1_LONG = (
    "I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes, "
    "so the routing team had results before the morning shift."
)
LETTER_TEXT = [
    LETTER_R1,
    LETTER_R2,
    LETTER_R3,
    NO_POINT,
    "Suggested by ChatGPT",
    LETTER_B4,
    "Not answered yet",
    "Answered in paragraph 2",
    "Answered in paragraph 3",
]


def letter_para(page, number: int):
    """The numbered body paragraphs of the letter (greeting and sign-off carry no number)."""
    return page.locator(f'[data-wg-paragraph][aria-label^="Paragraph {number} of"]')


def check_letter(
    browser, base: str, theme: str, width: int, height: int, shots: Path
) -> tuple[list[str], int, list[Path]]:
    """The cover letter at one size and theme: the requirement lane, the suggestion that is
    not in the draft, the word count, and (wide) the C2 run of 6.4 on the board."""
    tally = Tally(f"letter {theme} {width}")
    taken: list[Path] = []
    wide = width >= WIDE
    context, page, problems = new_page(browser, width, height)
    url = f"{base}/dev/widget?theme={theme}&display=fullscreen&session="
    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": LETTER})["session_id"])
    page.wait_for_selector(".wg-board", timeout=10000)
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)
    page.wait_for_selector("[data-wg-requirement]", timeout=10000)

    board = page.locator(".wg-pane-board").text_content() or ""
    for expected in LETTER_TEXT:
        tally.check(expected in board, f"the board does not say {expected!r}")
    tally.check(
        page.locator("[data-wg-requirement]").count() == 3,
        f"expected 3 requirement chips, found {page.locator('[data-wg-requirement]').count()}",
    )
    tally.check(
        page.locator("[data-wg-answer]").count() == 1,
        "expected one socket for the requirement no point answers",
    )
    tally.check(
        page.locator("[data-wg-answer]").text_content() is not None
        and NO_POINT in (page.locator("[data-wg-answer]").text_content() or ""),
        f"the open requirement does not say {NO_POINT!r}",
    )
    marks = page.locator(".wg-req-mark[role=img]").evaluate_all(
        "els => els.map(e => e.getAttribute('aria-label'))"
    )
    tally.check(
        sorted(marks)
        == sorted(
            [
                "Answered",
                "Answered",
                "Not answered yet",
            ]
        ),
        f"the requirement marks are not labelled answered, answered, not answered: {marks}",
    )

    # The suggestion is a socket on the evidence it was found for, and says who suggested it.
    socket_box = page.locator(".wg-chip.wg-socket", has_text=LETTER_B4)
    tally.check(socket_box.count() == 1, "expected one suggestion socket for B4")
    tally.check(
        "Suggested by ChatGPT" in (socket_box.text_content() or ""),
        "the suggestion socket does not say who suggested it",
    )
    tally.check(
        {"Confirm", "Remove"} <= set(socket_box.locator("button").all_text_contents()),
        "the suggestion has no Confirm and Remove",
    )

    # The lane: beside "You say" where the board is wide or medium, above it where it is narrow.
    first = page.locator("[data-wg-point]").first
    lane = first.locator(".wg-lane").bounding_box()
    say = first.locator(".wg-say").bounding_box()
    if lane is None or say is None:
        tally.check(False, f"the first point has no lane or no You say: {lane} {say}")
    elif width >= 860:
        tally.check(
            say["x"] >= lane["x"] + lane["width"] - 1 and abs(say["y"] - lane["y"]) < 8,
            f"the lane is not beside You say: lane {lane}, say {say}",
        )
    else:
        tally.check(
            say["y"] >= lane["y"] + lane["height"] - 1,
            f"the lane is not above You say: lane {lane}, say {say}",
        )
    head = page.locator(".wg-head-lane")
    tally.check(
        (head.count() == 1 and head.is_visible()) or width < 860,
        "the lane has no heading at this width",
    )

    tally.check(
        page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        )
        <= 0,
        "the page scrolls sideways",
    )
    inner = page.evaluate(
        """[...document.querySelectorAll('.wg-pane')]
            .filter(e => e.scrollWidth > e.clientWidth).map(e => e.className)"""
    )
    tally.check(not inner, f"a pane scrolls sideways: {inner}")
    smallest = page.evaluate(
        """Math.min(...[...document.querySelectorAll('button, [role=menuitem], textarea')]
            .map(e => e.getBoundingClientRect().height).filter(h => h > 0))"""
    )
    tally.check(smallest >= 44, f"a control is {smallest}px high; the minimum is 44")

    # Tall enough that the whole board is in the picture: the open requirement and the suggestion
    # are below the fold of an 800 px screen.
    shot = shots / f"s16-letter-{theme}-{width}.png"
    page.set_viewport_size({"width": width, "height": 1700})
    page.evaluate("document.fonts.ready.then(() => null)")
    page.screenshot(path=str(shot), full_page=False)
    page.set_viewport_size({"width": width, "height": height})
    taken.append(shot)

    # The draft: 99 words, and the unconfirmed sentence is not in it.
    if width < 860:
        page.get_by_role("button", name="Draft", exact=True).click()
    page.wait_for_selector("[data-wg-draft-head]", state="visible", timeout=5000)
    draft = page.locator(".wg-pane-draft").text_content() or ""
    tally.check(
        "99 words" in (page.locator("[data-wg-draft-head]").text_content() or ""),
        "the draft header does not say 99 words",
    )
    tally.check(
        "Dear Hiring Manager," in draft, "the draft does not open with the greeting"
    )
    tally.check(LETTER_B4 not in draft, "the unconfirmed sentence is in the draft")
    tally.check(
        "Suggested by ChatGPT" not in draft, "the draft shows the suggestion's label"
    )

    if wide:
        taken += letter_loop(page, tally, base, url, theme, width, shots)

    context.close()
    for problem in problems:
        tally.check(False, problem)
    tally.check(not problems, "the page logged errors")
    return tally.failures, tally.checks, taken


def letter_loop(
    page, tally: Tally, base: str, url: str, theme: str, width: int, shots: Path
):
    """C2 on the board with the keyboard and mouse a reader has (6.4, 6.5 layer 3), on a session of
    its own: answer the requirement, move the mentoring evidence under the new point, remove the
    suggestion, update the draft, then look at the requirement and its trace."""
    taken: list[Path] = []
    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": LETTER})["session_id"])
    page.wait_for_selector("[data-wg-requirement]", timeout=10000)
    page.wait_for_selector("[data-wg-paragraph]", state="attached", timeout=10000)
    still = boxes(page)

    # Selecting a requirement marks the points that answer it; selecting it again lets go.
    first_chip = page.locator("[data-wg-requirement]").first
    first_chip.click()
    tally.settles(
        page,
        "document.querySelector('[data-wg-requirement][aria-pressed=true]') "
        "&& document.querySelector('[data-answers]')",
        "selecting a requirement marks the point that answers it",
    )
    shot = shots / f"s16-letter-picked-{theme}-{width}.png"
    page.screenshot(path=str(shot), full_page=False)
    taken.append(shot)
    page.locator("[data-wg-requirement][aria-pressed=true]").click()
    tally.settles(
        page,
        "!document.querySelector('[data-answers]')",
        "selecting the requirement again lets it go",
    )

    # Step 1: a point of my own, beside the requirement nothing answers.
    page.locator("[data-wg-answer] button", has_text="Add a point").click()
    page.keyboard.type(LETTER_C)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        f"""[...document.querySelectorAll('[data-wg-point] .wg-text')]
            .some(e => e.textContent.includes({json.dumps(LETTER_C)}))
            && !document.querySelector('[data-wg-answer]')""",
        "the new point answers R3: the open requirement is gone and the point is on the board",
    )
    claimed = page.locator("[data-wg-requirement]", has_text=LETTER_R3)
    tally.check(
        claimed.count() == 1 and claimed.get_attribute("data-status") == "claimed",
        "R3 is not marked as claimed with no support yet",
    )
    tally.check(
        "Its point has no support yet" in (claimed.text_content() or ""),
        "the claimed requirement does not say its point has no support yet",
    )

    # Step 2: the mentoring evidence moves under the new point through "Move under…".
    chip = page.locator("[data-wg-chip]", has_text=LETTER_B3)
    chip.locator("[data-wg-menu]").click()
    page.get_by_role("menuitem", name="Move under…").click()
    page.get_by_role(
        "menuitem", name=re.compile(rf"^Point \d+: {re.escape(LETTER_C[:30])}")
    ).click()
    tally.settles(
        page,
        f"""[...document.querySelectorAll('[data-wg-point]')]
            .some(row => row.textContent.includes({json.dumps(LETTER_C)})
                && row.textContent.includes({json.dumps(LETTER_B3)}))""",
        "the mentoring evidence is under the new point",
    )
    tally.settles(
        page,
        f"""document.querySelector('[data-wg-requirement][data-status=answered]')
            && [...document.querySelectorAll('[data-wg-requirement]')].some(
                e => e.textContent.includes({json.dumps(LETTER_R3)})
                    && e.textContent.includes('Answered in paragraph 4'))""",
        "R3 reads 'Answered in paragraph 4' as soon as its point has the evidence",
    )
    tally.check(
        page.locator("[data-wg-update]").get_attribute("aria-disabled") != "true",
        "the draft is not marked out of date after the move",
    )

    # Step 3: the suggestion is not wanted; removing it asks once, and the socket goes.
    socket_box = page.locator(".wg-chip.wg-socket", has_text=LETTER_B4)
    socket_box.get_by_role("button", name="Remove", exact=True).click()
    socket_box.get_by_role("button", name="Remove", exact=True).click()
    tally.settles(
        page,
        f"""![...document.querySelectorAll('[data-wg-chip]')]
            .some(e => e.textContent.includes({json.dumps(LETTER_B4)}))""",
        "the removed suggestion is off the board",
    )

    # Step 4: update the draft; the fourth paragraph is the new point and its evidence.
    page.locator("[data-wg-update]").click()
    tally.settles(
        page,
        f"""[...document.querySelectorAll('[data-wg-paragraph][aria-label^="Paragraph 4 of"]')]
            .some(e => e.querySelector('[data-wg-text]')?.textContent === {json.dumps(LETTER_C2_PARAGRAPH)})""",
        "paragraph 4 of the draft is the new point and the mentoring evidence",
        timeout=10000,
    )
    fourth = letter_para(page, 4).locator("[data-wg-text]").text_content() or ""
    tally.check(
        fourth == LETTER_C2_PARAGRAPH, f"paragraph 4 reads {fourth!r}, not the C2 text"
    )
    tally.check(
        LETTER_B4 not in (page.locator(".wg-pane-draft").text_content() or ""),
        "the removed suggestion is in the draft",
    )
    r3 = page.locator("[data-wg-requirement]", has_text=LETTER_R3)
    tally.check(
        "Answered in paragraph 4" in (r3.text_content() or ""),
        f"after the update R3 reads {r3.text_content()!r}",
    )
    tally.check(
        (page.locator("[data-wg-update]").text_content() or "").strip() == "Up to date",
        "the update button is not 'Up to date' after the update",
    )
    after = boxes(page)
    for name, box in still.items():
        tally.check(
            box == after[name],
            f"the {name} moved when the draft was updated: {box} became {after[name]}",
        )
    page.set_viewport_size({"width": width, "height": 1100})
    page.evaluate("document.fonts.ready.then(() => null)")
    shot = shots / f"s16-letter-answered-{theme}-{width}.png"
    page.screenshot(path=str(shot), full_page=False)
    taken.append(shot)
    page.set_viewport_size({"width": width, "height": 800})

    # The trace of the new paragraph's first sentence names the job's own words.
    letter_para(page, 4).locator("[data-wg-sentence] .wg-sentence-hit").first.click()
    page.wait_for_selector("[data-wg-trace]", timeout=5000)
    trace = page.locator("[data-wg-trace]").text_content() or ""
    tally.check(
        "What the job asks for" in trace and "Job posting" in trace,
        f"the trace does not show the requirement and its source: {trace!r}",
    )
    tally.check(
        page.locator("[data-wg-trace-requirement] mark.wg-quoted").count() >= 1,
        "the requirement's own words are not marked in the trace",
    )
    page.locator("[data-wg-trace-requirement]").first.scroll_into_view_if_needed()
    shot = shots / f"s16-letter-trace-{theme}-{width}.png"
    page.screenshot(path=str(shot), full_page=False)
    taken.append(shot)

    # C3 (6.4): lengthen B1. The bar says what the update will make of the draft, and the update
    # leaves one sentence past the band: a hollow bar and a line that says so.
    page.keyboard.press("Escape")
    tally.settles(
        page,
        "!document.querySelector('[data-wg-trace]')",
        "Escape closes the trace before the next edit",
    )
    check_rhythm(page, tally, 9, 0, "9 sentences, 7 to 18 words", 28)
    chip = page.locator("[data-wg-chip]", has_text=LETTER_B1_OLD_START)
    chip.locator(".wg-text").click()
    page.keyboard.press("Control+A")
    page.keyboard.type(LETTER_B1_LONG)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        "document.querySelector('.wg-length-left')?.textContent === '106 words, 116 after update'",
        "after the edit the length bar reads '106 words, 116 after update'",
    )
    tally.check(
        page.locator(".wg-length-tick").count() == 1,
        "the length bar has no tick for the planned count",
    )
    page.locator("[data-wg-update]").click()
    tally.settles(
        page,
        "document.querySelector('.wg-length-left')?.textContent === '116 words'"
        " && !document.querySelector('.wg-length-tick')",
        "after the update the length bar reads '116 words' with no tick",
        timeout=10000,
    )
    check_rhythm(page, tally, 9, 1, "9 sentences. 1 is longer than 24 words.", 28)
    fifth = page.locator("[data-wg-rhythm-bar]").nth(4)
    tally.check(
        fifth.get_attribute("data-hollow") is not None
        and (fifth.get_attribute("aria-label") or "").startswith("28 words"),
        f"the fifth bar should be the hollow 28-word one: {fifth.get_attribute('aria-label')!r}",
    )
    changes = page.get_by_role("button", name="Show changes")
    changes.click()
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-diff]').length === 2",
        "'Show changes' marks the lengthened sentence",
    )
    removed = (page.locator("[data-wg-diff=removed]").text_content() or "").strip()
    added = (page.locator("[data-wg-diff=added]").text_content() or "").strip()
    tally.check(
        removed == "minutes."
        and added
        == "minutes, so the routing team had results before the morning shift.",
        f"the changes read {removed!r} and {added!r}",
    )
    shot = shots / f"s17-letter-long-{theme}-{width}.png"
    page.screenshot(path=str(shot), full_page=False)
    taken.append(shot)
    changes.click()
    return taken


def check_safe_guard(
    browser, base: str, shots: Path
) -> tuple[list[str], int, list[Path]]:
    """A host whose background leaves the board's text under 4.5:1: it puts its own colours back."""
    tally = Tally("safe guard")
    context, page, problems = new_page(browser, 1280, 800)
    page.add_init_script(
        """new MutationObserver((_, watch) => {
            const root = document.documentElement;
            if (!root) return;
            root.style.setProperty('--color-background-primary', '#9A9A9A');
            watch.disconnect();
        }).observe(document, { childList: true, subtree: true });"""
    )
    session = post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"]
    page.goto(f"{base}/dev/widget?theme=light&display=fullscreen&session={session}")
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)
    tally.settles(
        page,
        "document.documentElement.hasAttribute('data-wg-safe')",
        "the board saw the host's unreadable colours and set data-wg-safe",
    )
    background = page.evaluate(
        "getComputedStyle(document.documentElement).getPropertyValue('--wg-bg').trim().toLowerCase()"
    )
    tally.check(
        background != "#9a9a9a",
        f"the board still draws on the host's {background}",
    )
    shot = shots / "s13-board-safe-guard-1280.png"
    page.screenshot(path=str(shot), full_page=False)
    context.close()
    for problem in problems:
        tally.check(False, problem)
    tally.check(not problems, "the page logged errors")
    return tally.failures, tally.checks, [shot]


# The words the help panel must say (06 6.8): one lead per limit, in the order the board lists them.
HELP_LEADS = (
    "A quote proves words, not meaning.",
    "Numbers are checked as digits.",
    "The plain writer is plain.",
    "One kind of message.",
    "Not yet seen in ChatGPT.",
)
# A real DOM selection in the Cutover notes, from character `from` to `to` (06 6.3, E3 step 2).
SELECT_IN_SOURCE = """([from, to]) => {
  const box = document.querySelector('[data-wg-source]');
  const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  let pos = 0, start = null, end = null, n;
  while ((n = walker.nextNode())) {
    const len = n.textContent.length;
    if (start === null && from < pos + len) start = [n, from - pos];
    if (end === null && to <= pos + len) { end = [n, to - pos]; break; }
    pos += len;
  }
  const r = document.createRange(); r.setStart(...start); r.setEnd(...end);
  const s = getSelection(); s.removeAllRanges(); s.addRange(r);
  return box.textContent.slice(from, to);
}"""
SUPPORT_SENTENCE = "Support has no trained cover for the week of 11 January"
C_E3 = "Support cannot cover a 14 January cutover."
P_C_E3 = f"{C_E3} {SUPPORT_SENTENCE}."
# What the controls inside an open panel must measure at least (05 5.5).
TARGETS_IN = """(sel) => Math.min(...[...document.querySelectorAll(
    sel + ' button, ' + sel + ' [role=radio], ' + sel + ' [role=spinbutton], ' + sel + ' textarea, ' + sel + ' input'
)].map(e => e.getBoundingClientRect().height).filter(h => h > 0))"""


def show(page, name: str) -> None:
    """Where the panes are not side by side only one shows: press the switch for the pane that holds
    what comes next ("Structure" or "Draft"). Side by side, there is nothing to press."""
    pane = ".wg-pane-board" if name == "Structure" else ".wg-pane-draft"
    if not page.locator(pane).is_visible():
        page.get_by_role("button", name=name, exact=True).click()
        page.wait_for_function(
            f"document.querySelector({json.dumps(pane)})?.offsetParent !== null"
        )


def within_screen(page, tally: Tally, selector: str, what: str) -> None:
    """A panel that opens over the board stays inside the screen, sideways and from top to bottom, and
    reaches no further than the page's side margins (a panel cut off at an edge reads as a bug)."""
    box = page.locator(selector).first.bounding_box()
    view = page.evaluate("({w: innerWidth, h: innerHeight})")
    tally.check(
        box is not None
        and box["x"] >= -0.5
        and box["x"] + box["width"] <= view["w"] + 0.5,
        f"{what} is not inside the screen sideways: {box} in {view}",
    )
    tally.check(
        box is not None
        and box["y"] >= -0.5
        and box["y"] + box["height"] <= view["h"] + 0.5,
        f"{what} hangs below or above the screen: {box} in {view}",
    )
    tally.check(
        page.evaluate(
            "document.documentElement.scrollWidth - document.documentElement.clientWidth"
        )
        <= 0,
        f"{what} made the page scroll sideways",
    )
    tally.check(
        page.evaluate(
            """() => [...document.querySelectorAll('*')]
                .filter(e => e.scrollLeft !== 0).map(e => e.className.toString() + ':' + e.scrollLeft)"""
        )
        == [],
        f"{what} scrolled something sideways (the board behind it is cut off at the left)",
    )
    tally.check(
        page.evaluate(TARGETS_IN, selector) >= 44,
        f"a control inside {what} is under 44px high",
    )


def popovers(
    page, tally: Tally, base: str, url: str, theme: str, width: int, shots: Path
):
    """The panels and menus of 5.7 on a session of their own: Help, the role and length popovers, the
    reverse trace (a chip or a row to the sentences it wrote), and the tray a removed point leaves."""
    taken: list[Path] = []
    page.goto(url + post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"])
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)
    a1, a2, _ = page.evaluate(POINT_IDS)
    row = lambda i: f'[data-wg-point="{i}"]'  # noqa: E731

    # Help: the five limits of 6.8, from the top bar; Escape closes it and gives focus back.
    help_button = page.locator("[data-wg-popover=help]")
    tally.check(help_button.text_content() == "Help", "the top bar has no Help button")
    help_button.click()
    page.wait_for_selector(".wg-help", timeout=3000)
    leads = page.locator(".wg-help-list li strong").all_text_contents()
    tally.check(tuple(leads) == HELP_LEADS, f"the help lists {leads}")
    tally.check(
        page.locator(".wg-help").get_attribute("role") == "dialog"
        and bool(page.locator(".wg-help").get_attribute("aria-label")),
        "the help panel is not a named dialog",
    )
    within_screen(page, tally, ".wg-help", "the help panel")
    shot = shots / f"s17-help-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    page.keyboard.press("Escape")
    tally.settles(
        page,
        "!document.querySelector('.wg-help')"
        " && document.activeElement?.dataset.wgPopover === 'help'",
        "Escape closes the help and returns focus to its button",
    )

    # The role popover on point A: three roles, the current one checked; arrows move; leaving it out.
    role = page.locator(f'{row(a1)} [data-wg-popover="role:{a1}"]')
    tally.check(
        "Paragraph 2 of 5" in (role.text_content() or ""),
        f"point A's gutter says {role.text_content()!r}",
    )
    role.click()
    page.wait_for_selector(".wg-roles", timeout=3000)
    radios = page.locator(".wg-roles [role=radio]")
    tally.check(
        page.evaluate(
            "[...document.querySelectorAll('.wg-roles [role=radio]')].map(e => e.dataset.wgRole + ':' + e.getAttribute('aria-checked')).join()"
        )
        == "paragraph:true,sentence:false,omit:false",
        "the role popover does not list paragraph (checked), sentence, omit",
    )
    tally.check(
        page.evaluate("document.activeElement?.dataset.wgRole") == "paragraph",
        "focus does not start on the role the point has now",
    )
    page.keyboard.press("ArrowDown")
    tally.check(
        page.evaluate("document.activeElement?.dataset.wgRole") == "sentence",
        "ArrowDown does not move to the next role",
    )
    within_screen(page, tally, ".wg-popover", "the role popover")
    shot = shots / f"s17-role-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    radios.nth(2).click()
    tally.settles(
        page,
        f"""!document.querySelector('.wg-roles')
            && document.querySelector('[data-wg-update]')?.getAttribute('aria-label') === 'Update draft, 1 out of date'
            && document.querySelector('[data-wg-point="{a1}"] [data-wg-popover="role:{a1}"]')
                ?.textContent.includes('Not in this draft')""",
        "leaving a point out closes the popover, marks the draft out of date and says so in the gutter",
    )
    tally.check(
        page.evaluate(f"document.activeElement?.dataset.wgFocus === {json.dumps(a1)}"),
        "focus did not return to the point after its role changed",
    )
    page.locator(f'[data-wg-menu="{a1}"]').click()
    page.get_by_role("menuitem", name="Put it back in the draft").click()
    tally.settles(
        page,
        f"""document.querySelector('[data-wg-point="{a1}"] [data-wg-popover="role:{a1}"]')
            ?.textContent.includes('Paragraph 2 of 5')""",
        "Put it back in the draft restores the paragraph",
    )

    # The length popover: it starts inherited, one press makes it the node's own, Reset gives it back.
    style = page.locator(f'{row(a2)} [data-wg-popover="style:{a2}"]')
    style.click()
    page.wait_for_selector(".wg-style", timeout=3000)
    tally.check(
        page.locator(".wg-style .wg-stepper").count() == 3
        and page.locator(".wg-style .wg-stepper[data-inherited]").count() == 3,
        "the length popover does not open with three inherited steppers",
    )
    reset = page.get_by_role("button", name="Reset to document")
    tally.check(
        reset.is_disabled(), "Reset to document is enabled before anything changed"
    )
    words = page.locator(
        ".wg-style [role=spinbutton][aria-label='Upper end of Words in a sentence']"
    )
    before = int(words.get_attribute("aria-valuenow"))
    words.focus()
    page.keyboard.press("ArrowUp")
    tally.settles(
        page,
        f"""document.querySelector(".wg-style [role=spinbutton][aria-label='Upper end of Words in a sentence']")
            ?.getAttribute('aria-valuenow') === '{before + 1}'
            && document.querySelectorAll('.wg-style .wg-stepper[data-inherited]').length === 2""",
        f"ArrowUp raises the upper end from {before} to {before + 1} and makes it the point's own",
    )
    tally.check(
        not reset.is_disabled(), "Reset to document stays disabled after a change"
    )
    within_screen(page, tally, ".wg-popover", "the length popover")
    shot = shots / f"s17-length-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    reset.click()
    tally.settles(
        page,
        "!document.querySelector('.wg-style')",
        "Reset to document closes the length popover",
    )
    page.locator(f'{row(a2)} [data-wg-popover="style:{a2}"]').click()
    page.wait_for_selector(".wg-style", timeout=3000)
    tally.check(
        page.locator(".wg-style .wg-stepper[data-inherited]").count() == 3,
        "after Reset to document the steppers are not inherited again",
    )
    page.mouse.click(2, 2)  # a press outside closes it
    tally.settles(
        page,
        "!document.querySelector('.wg-style')",
        "a press outside closes the length popover",
    )

    # The reverse trace (5.8): a chip's "From ..." line and a row's support light the sentences they wrote.
    chip = page.locator("[data-wg-chip][data-traceable]", has_text="11 of 38")
    chip.locator(".wg-chip-from").click()
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-sentence][data-selected]').length === 1",
        "pressing a chip lights exactly the sentence it wrote",
    )
    lit = page.locator("[data-wg-sentence][data-selected]")
    tally.check(
        "11 of 38" in (lit.text_content() or "")
        and chip.get_attribute("data-traced") is not None,
        f"the lit sentence reads {lit.text_content()!r} or the chip is not marked traced",
    )
    show(page, "Draft")
    tally.check(
        para(page, 2).locator("[data-wg-sentence][data-selected]").count() == 1,
        "the lit sentence is not in paragraph 2",
    )
    shot = shots / f"s17-chip-trace-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    page.keyboard.press("Escape")
    tally.settles(
        page,
        "!document.querySelector('[data-wg-sentence][data-selected]')"
        " && !document.querySelector('[data-traced]')",
        "Escape lets go of the traced chip and its sentence",
    )
    show(page, "Structure")
    page.locator(f"{row(a1)} .wg-support").click()
    tally.settles(
        page,
        """document.querySelectorAll('[data-wg-sentence][data-selected]').length === 1
            && document.querySelector('[data-wg-sentence][data-selected]').textContent.trim()
                === 'The billing data is not ready for a 14 January cutover.'""",
        "pressing a point's support lights the one sentence the point wrote, not its evidence's",
    )
    tally.check(
        page.locator(f"{row(a1)}").get_attribute("data-traced") is not None,
        "the traced row is not marked",
    )
    page.keyboard.press("Escape")
    chip.locator("[data-wg-menu]").click()
    page.get_by_role("menuitem", name="Show in the draft").click()
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-sentence][data-selected]').length === 1",
        "the chip's menu item 'Show in the draft' lights its sentence",
    )
    page.keyboard.press("Escape")
    tally.settles(
        page,
        "!document.querySelector('[data-wg-sentence][data-selected]')",
        "Escape lets go of the sentence the menu lit",
    )

    # The tray: removing point A leaves its two pieces of support unconnected; connect them again.
    page.locator(f'[data-wg-menu="{a1}"]').click()
    page.get_by_role("menuitem", name="Remove").click()
    page.get_by_role("button", name="Remove", exact=True).click()
    page.wait_for_selector("[data-wg-tray]", timeout=5000)
    items = page.locator("[data-wg-unconnected]")
    tally.check(items.count() == 2, f"the tray holds {items.count()} items, not 2")
    tray = page.locator("[data-wg-tray]").text_content() or ""
    tally.check(
        "Not connected" in tray
        and "Not connected, so not written." in tray
        and "11 of 38 merchant accounts" in tray,
        f"the tray does not say what is loose and why: {tray!r}",
    )
    tally.check(
        page.locator("[data-wg-point]").count() == 2,
        "the removed point is still on the board",
    )
    page.locator("[data-wg-tray]").scroll_into_view_if_needed()
    shot = shots / f"s17-tray-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    items.first.locator("[data-wg-menu]").click()
    targets = page.locator("[data-wg-tray] [role=menuitem]").all_text_contents()
    tally.check(
        len(targets) >= 2 and all(t.strip() for t in targets),
        f"the Connect to menu offers {targets}",
    )
    within_screen(page, tally, "[data-wg-tray] [role=menu]", "the Connect to menu")
    page.get_by_role("menuitem").first.click()
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-unconnected]').length === 1",
        "connecting one piece takes it out of the tray",
    )
    page.locator("[data-wg-unconnected] [data-wg-menu]").first.click()
    page.get_by_role("menuitem").first.click()
    tally.settles(
        page,
        "!document.querySelector('[data-wg-tray]')",
        "the tray goes away when nothing is left in it",
    )
    return taken


def e3(page, tally: Tally, base: str, url: str, theme: str, width: int, shots: Path):
    """E2, then E3 of 06 6.3 on a session of its own: reword C, quote a selected passage under it, fill the
    deadline, read "81 words, 105 after update", update, read the draft; the card's line; the Style sheet."""
    taken: list[Path] = []
    sent: list[str] = []
    answers: list[str] = []

    def route(r) -> None:
        body = r.request.post_data or ""
        response = r.fetch()
        if '"update_draft"' in body:
            sent.append(body)
        if '"add_evidence"' in body:
            answers.append(response.text())
        r.fulfill(response=response)

    page.route("**/mcp", route)
    sid = post_json(f"{base}/dev/seed", {"fixture": FIXTURE})["session_id"]
    page.goto(url + sid)
    page.wait_for_selector("[data-wg-paragraph]", state="attached", timeout=10000)
    page.wait_for_selector(".wg-spine-row [data-wg-focus]", timeout=10000)
    _, _, c = page.evaluate(POINT_IDS)
    drafted = page.locator(".wg-pane-draft").is_visible()
    update = page.locator("[data-wg-update]")

    # E2: reword A1 and update, so the draft stands at 81 words (version 2).
    page.locator("[data-wg-chip]", has_text="11 of 38").locator(".wg-text").click()
    page.keyboard.press("Control+A")
    page.keyboard.type(A1_E2)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        "document.querySelector('[data-wg-update]')?.getAttribute('aria-label') === 'Update draft, 1 out of date'",
        "E2: the edit marks the draft out of date",
    )
    show(page, "Draft")
    update.click()
    tally.settles(
        page,
        "document.querySelector('[data-wg-update]')?.textContent.trim() === 'Up to date'",
        "E2: the draft updates",
    )
    still = boxes(page) if drafted else None
    tally.check(
        para_text(page, 2) == P_A_E2, f"E2: paragraph 2 reads {para_text(page, 2)!r}"
    )

    show(page, "Structure")

    # E3 step 1: reword C. Its paragraph is stale; C is still bare.
    page.locator(f'[data-wg-point="{c}"] [data-wg-focus="{c}"]').click()
    page.keyboard.press("Control+A")
    page.keyboard.type(C_E3)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        f"document.querySelector('[data-wg-point=\"{c}\"] .wg-text')?.textContent.includes({json.dumps(C_E3)})"
        " && document.querySelector('[data-wg-update]')?.getAttribute('aria-label') === 'Update draft, 1 out of date'",
        "E3 step 1: C reads its new words and paragraph 4 is out of date",
    )

    # E3 step 2: Sources, a real selection of 333 to 388, "Quote from a source" on C.
    page.get_by_role("button", name="Sources").click()
    page.wait_for_selector("[data-wg-source]", timeout=5000)
    marks_before = page.locator("[data-wg-source] mark.wg-quoted").count()
    tally.check(
        marks_before == 3, f"the source marks {marks_before} quoted spans before, not 3"
    )
    tally.check(
        page.evaluate(SELECT_IN_SOURCE, [333, 388]) == SUPPORT_SENTENCE,
        "the selection in the source is not the support sentence",
    )
    bar = page.locator("[data-wg-quotebar]")
    tally.settles(
        page,
        "document.querySelector('[data-wg-quotebar]')?.textContent.includes('11 words selected.')",
        "the quote bar counts the 11 words selected",
    )
    tally.check(
        "Now choose “Quote from a source” on the point it backs."
        in (bar.text_content() or ""),
        f"the quote bar does not say what to do next: {bar.text_content()!r}",
    )
    # The moment E3 step 2 describes: the passage is selected and the bar says what to do next. Bring the
    # selection into the middle of the drawer, so the shot shows the words and not their top edge.
    page.evaluate(
        "() => getSelection().getRangeAt(0).startContainer.parentElement.scrollIntoView({block: 'center'})"
    )
    tally.check(
        page.evaluate(
            """() => { const r = getSelection().getRangeAt(0).getBoundingClientRect();
              return r.top >= 0 && r.bottom <= innerHeight; }"""
        ),
        "the selected passage is inside the screen when the quote bar asks for the point",
    )
    shot = shots / f"s17-quote-selected-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    if width < 860:
        # The sheet covers the lower part of the screen: scroll the point's button into the strip above it.
        page.locator(f'[data-wg-quote="{c}"]').evaluate(
            "el => el.scrollIntoView({block: 'start'})"
        )
    page.locator(f'[data-wg-quote="{c}"]').click()
    chip = page.locator(f'[data-wg-point="{c}"] [data-wg-chip]')
    tally.settles(
        page,
        f"""document.querySelector('[data-wg-point="{c}"] [data-wg-chip]')?.textContent.includes({json.dumps(SUPPORT_SENTENCE)})""",
        "the selected passage becomes a chip under C",
    )
    tally.check(
        "From Cutover notes" in (chip.text_content() or ""),
        f"the new chip does not say where it is from: {chip.text_content()!r}",
    )
    seen = "".join(answers).replace("\\", "")
    tally.check(
        len(answers) == 1
        and re.search(r'"char_start":\s*333', seen) is not None
        and re.search(r'"char_end":\s*388', seen) is not None,
        f"the server did not resolve the quote to chars 333 to 388: {seen[:300]!r}",
    )
    tally.settles(
        page,
        "document.querySelectorAll('[data-wg-source] mark.wg-quoted').length === 4",
        "the source marks a fourth quoted span",
    )
    span = page.locator("[data-wg-source] mark.wg-quoted", has_text=SUPPORT_SENTENCE)
    tally.check(
        span.count() == 1 and span.get_attribute("data-wg-base") == "333",
        "the new mark does not start at character 333",
    )
    within_screen(page, tally, "[data-wg-quotebar]", "the quote bar")
    span.scroll_into_view_if_needed()
    shot = shots / f"s17-quote-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    page.keyboard.press("Escape")
    if page.locator("[data-wg-drawer]").count():
        page.get_by_role("button", name="Sources").click()

    # E3 step 3: the deadline.
    page.locator(".wg-socket", has_text="deadline").locator("textarea").click()
    page.keyboard.type(DEADLINE_ANSWER)
    page.keyboard.press("Enter")
    tally.settles(
        page,
        "document.querySelector('[data-wg-update]')?.getAttribute('aria-label') === 'Update draft, 2 out of date'",
        "paragraphs 4 and 5 are out of date",
    )
    tally.check(
        (page.locator(".wg-length-left").text_content() or "")
        == "81 words, 105 after update"
        and page.locator(".wg-length-tick").count() == 1,
        f"the length bar reads {page.locator('.wg-length-left').text_content()!r}",
    )
    if drafted:
        shot = shots / f"s17-e3-planned-{theme}-{width}.png"
        page.screenshot(path=str(shot))
        taken.append(shot)

    # E3 step 4: update. Two paragraphs rewritten, three unchanged; the words of 6.3.
    before = {n: para_text(page, n) for n in (1, 2, 3)}
    show(page, "Draft")
    update.click()
    tally.settles(
        page,
        """document.querySelector('.wg-toast-region')?.textContent
            .includes('Draft updated. 2 paragraphs rewritten, 3 unchanged.')""",
        "the toast reads 'Draft updated. 2 paragraphs rewritten, 3 unchanged.'",
    )
    tally.check(
        para_text(page, 4) == P_C_E3, f"paragraph 4 reads {para_text(page, 4)!r}"
    )
    tally.check(
        para_text(page, 5) == P_ASK_FILLED, f"paragraph 5 reads {para_text(page, 5)!r}"
    )
    tally.check(
        {n: para_text(page, n) for n in (1, 2, 3)} == before,
        "paragraphs 1 to 3 changed although they were not out of date",
    )
    tally.check(len(sent) == 2, f"expected two update_draft calls, got {len(sent)}")
    tally.check(
        (page.locator(".wg-length-left").text_content() or "") == "105 words"
        and page.locator(".wg-length-tick").count() == 0,
        f"after the update the bar reads {page.locator('.wg-length-left').text_content()!r}",
    )
    if drafted:
        check_rhythm(page, tally, 10, 0, "10 sentences, 6 to 15 words", 28)
        tally.check(
            boxes(page) == still,
            f"a box moved between E2 and E3: {still} then {boxes(page)}",
        )
        shot = shots / f"s17-e3-done-{theme}-{width}.png"
        page.screenshot(path=str(shot))
        taken.append(shot)
    page.unroute("**/mcp")

    # The card's one line, from the same session: a single detail is left.
    page.goto(f"{base}/dev/widget?session={sid}&theme={theme}")
    page.wait_for_selector(".wg-card", timeout=10000)
    card = page.locator(".wg-card").text_content() or ""
    tally.check(
        "1 detail is missing." in card,
        f"the card does not say '1 detail is missing.': {card!r}",
    )

    # The document's Style sheet: a target of 60 to 100 turns 105 words into "5 over".
    page.goto(url + sid)
    page.wait_for_selector("[data-wg-paragraph]", state="attached", timeout=10000)
    page.locator("[data-wg-popover=style-sheet]").click()
    page.wait_for_selector(".wg-style.wg-sheet", timeout=3000)
    within_screen(page, tally, ".wg-popover", "the Style sheet")
    lower = page.locator(
        "[role=spinbutton][aria-label='Lower end of Length of the draft']"
    )
    upper = page.locator(
        "[role=spinbutton][aria-label='Upper end of Length of the draft']"
    )
    tally.check(
        (lower.get_attribute("aria-valuenow"), upper.get_attribute("aria-valuenow"))
        == ("80", "140"),
        "the Style sheet does not open on the seeded target of 80 to 140",
    )
    apply = page.get_by_role("button", name="Apply")
    tally.check(apply.is_disabled(), "Apply is enabled before anything changed")
    lower.focus()
    for _ in range(2):
        page.keyboard.press("ArrowDown")
    upper.focus()
    for _ in range(4):
        page.keyboard.press("ArrowDown")
    tally.check(
        (lower.get_attribute("aria-valuenow"), upper.get_attribute("aria-valuenow"))
        == ("60", "100"),
        "the steppers do not read 60 to 100",
    )
    tally.check(not apply.is_disabled(), "Apply is disabled after a change")
    shot = shots / f"s17-style-sheet-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    apply.click()
    tally.settles(
        page,
        "!document.querySelector('.wg-sheet')"
        " && document.querySelector('.wg-length-left')?.textContent === '105 words, 5 over'",
        "after Apply the sheet closes and the bar reads '105 words, 5 over'",
    )
    show(page, "Draft")
    shot = shots / f"s17-over-{theme}-{width}.png"
    page.screenshot(path=str(shot))
    taken.append(shot)
    return taken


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
            screenshots: list[Path] = [
                shots / f"s12-inline-{theme}-{width}.png" for theme, width in RUNS
            ]
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch()
                for theme, width in RUNS:
                    found, count = check_theme(
                        browser, base, session, theme, width, shots
                    )
                    failures += found
                    total += count
                for theme, width, height in BOARD_RUNS:
                    found, count, taken = check_board(
                        browser, base, theme, width, height, shots
                    )
                    failures += found
                    total += count
                    screenshots += taken
                for theme, width, height in BOARD_RUNS:
                    found, count, taken = check_letter(
                        browser, base, theme, width, height, shots
                    )
                    failures += found
                    total += count
                    screenshots += taken
                found, count, taken = check_safe_guard(browser, base, shots)
                failures += found
                total += count
                screenshots += taken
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
    print(f"check-widget OK: {total} checks, {len(screenshots)} screenshots in {shots}")
    for shot in screenshots:
        print(f"  {shot}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
