#!/usr/bin/env python3
"""Save the cover letter's BoardView at C1, after C2's first step, after C2, and at C3 before and after its update, as JSON for the widget's tests.

The email fixture (`email-board.json`) was saved from the server once; these are saved the same
way, through `graph/service.load_board`, so the widget's selector tests read what the server
really sends. Run from the repository root: `python3 scripts/dump_board_fixtures.py`.
"""

from __future__ import annotations

import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
API = ROOT / "services" / "assistant-api"
sys.path[:0] = [str(API), str(API / "tests")]

from demo_helpers import L_B1_LONG, L_C_POINT, Letter, do_c2_steps  # noqa: E402

from assistant_api.graph import service  # noqa: E402
from assistant_api.storage import SessionStore  # noqa: E402

OUT = ROOT / "apps" / "chatgpt-widget" / "src" / "state" / "fixtures"


def save(letter: Letter, name: str) -> None:
    board = service.load_board(letter.sid, store=letter.store)
    text = json.dumps(
        board.model_dump(mode="json"), indent=2, sort_keys=True, ensure_ascii=False
    )
    (OUT / name).write_text(text + "\n", encoding="utf-8")
    print(f"{name}: version {board.version}, {len(text)} characters")


def main() -> None:
    with tempfile.TemporaryDirectory() as tmp:
        letter = Letter(SessionStore(Path(tmp) / "sessions.json"))
        save(letter, "letter-board.json")
        do_c2_steps(letter)
        letter.update(4)
        save(letter, "letter-board-answered.json")
        # C3 step 1: B1 is reworded and the draft is out of date; step 2: the update.
        letter.change(4, {"op": "edit", "id": letter.ids["B1"], "text": L_B1_LONG})
        save(letter, "letter-board-edited.json")
        letter.update(5)
        save(letter, "letter-board-long.json")

    # R3 is claimed, not answered, while the point that addresses it has nothing behind it.
    with tempfile.TemporaryDirectory() as tmp:
        claimed = Letter(SessionStore(Path(tmp) / "sessions.json"))
        claimed.change(
            1,
            {
                "op": "add_point",
                "text": L_C_POINT,
                "parent": claimed.ids["main"],
                "addresses": [claimed.ids["R3"]],
            },
        )
        save(claimed, "letter-board-claimed.json")


if __name__ == "__main__":
    main()
