#!/usr/bin/env python3
"""Recompute the contrast ratios of the board's colour tokens (05 section 5.5).

Reads the fallback hex of each token in apps/chatgpt-widget/src/tokens.css, per theme, and checks
that (1) every text pair is at least 4.5:1 and every graphical pair at least 3:1, and (2) each
ratio, rounded to two places, equals the value the plan states. A mismatch with the plan is a
plan error and is reported as one.

Rule colours (--wg-rule, --wg-rule-strong) are decorative and not checked.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

TOKENS = Path(__file__).resolve().parent.parent / "apps/chatgpt-widget/src/tokens.css"

TEXT_MIN = 4.5
GRAPHIC_MIN = 3.0

# (foreground, background, minimum, {theme: ratio the plan states})
PAIRS: list[tuple[str, str, float, dict[str, float]]] = [
    ("ink", "bg", TEXT_MIN, {"light": 19.44, "dark": 13.63}),
    ("ink-2", "bg", TEXT_MIN, {"light": 6.58, "dark": 7.77}),
    ("ink-3", "bg", TEXT_MIN, {"light": 5.10, "dark": 5.72}),
    ("thread-1", "bg", TEXT_MIN, {"light": 6.09, "dark": 7.33}),
    ("thread-2", "bg", TEXT_MIN, {"light": 4.88, "dark": 7.42}),
    ("thread-3", "bg", TEXT_MIN, {"light": 5.32, "dark": 7.80}),
    ("thread-4", "bg", TEXT_MIN, {"light": 6.14, "dark": 7.11}),
    ("thread-5", "bg", TEXT_MIN, {"light": 5.75, "dark": 8.75}),
    ("danger", "bg", TEXT_MIN, {"light": 6.57, "dark": 7.04}),
    ("socket", "bg", GRAPHIC_MIN, {"light": 3.11, "dark": 3.86}),
    ("pill-ink", "pill-bg", TEXT_MIN, {}),
]
# Text on a tint is always --wg-ink. Plan 5.5 gives one ratio per tint, in tint order (the
# plan first said "15.7 to 16.0" for light; the real range is 15.65 to 16.03).
TINT_PLAN = {
    "light": [15.88, 16.03, 15.95, 15.65, 15.96],
    "dark": [10.46, 10.50, 10.34, 10.55, 10.09],
}
for n in range(1, 6):
    PAIRS.append(
        ("ink", f"tint-{n}", TEXT_MIN, {t: v[n - 1] for t, v in TINT_PLAN.items()})
    )


def parse_blocks(css: str) -> dict[str, dict[str, str]]:
    """Map theme -> {token name: fallback hex} for the light and dark blocks."""
    themes: dict[str, dict[str, str]] = {"light": {}, "dark": {}}
    token = re.compile(r"--wg-([a-z0-9-]+):\s*(?:var\([^,]+,\s*)?(#[0-9A-Fa-f]{6})\b")
    for selector, body in re.findall(r"(:root(?:\[[^\]]*\])?)\s*\{([^}]*)\}", css):
        theme = "dark" if 'data-theme="dark"' in selector else "light"
        for name, value in token.findall(body):
            themes[theme][name] = value.upper()
    return themes


def luminance(hex_colour: str) -> float:
    def channel(i: int) -> float:
        c = int(hex_colour[1 + 2 * i : 3 + 2 * i], 16) / 255
        return c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4

    return 0.2126 * channel(0) + 0.7152 * channel(1) + 0.0722 * channel(2)


def ratio(a: str, b: str) -> float:
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + 0.05) / (lo + 0.05)


def main() -> int:
    themes = parse_blocks(TOKENS.read_text(encoding="utf-8"))
    # The dark block only overrides what differs; everything else comes from light.
    themes["dark"] = {**themes["light"], **themes["dark"]}

    failures: list[str] = []
    checked = 0
    print(f"{'pair':<22}{'theme':<7}{'ratio':>7}{'min':>6}{'plan':>7}")
    for theme in ("light", "dark"):
        values = themes[theme]
        for fg, bg, minimum, plan in PAIRS:
            if fg not in values or bg not in values:
                failures.append(
                    f"{theme}: --wg-{fg} or --wg-{bg} is missing from tokens.css"
                )
                continue
            got = ratio(values[fg], values[bg])
            shown = f"{got:.2f}"
            stated = plan.get(theme)
            checked += 1
            print(
                f"{fg + ' on ' + bg:<22}{theme:<7}{shown:>7}{minimum:>6}{stated if stated else '':>7}"
            )
            if got < minimum:
                failures.append(f"{theme}: {fg} on {bg} is {shown}, under {minimum}")
            if stated is not None and shown != f"{stated:.2f}":
                failures.append(
                    f"PLAN ERROR {theme}: {fg} on {bg} is {shown}; the plan says {stated:.2f}"
                )

    if failures:
        print(f"\n{len(failures)} problem(s):")
        for line in failures:
            print(f"  {line}")
        return 1
    print(
        f"\ncontrast OK: {checked} pairs, all at or above their minimum and equal to the plan"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
