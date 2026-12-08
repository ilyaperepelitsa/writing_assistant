"""The 6.3 email session driven through `graph/service.py`, shared by the graph test files."""

from __future__ import annotations

import asyncio

from fixtures_text import NOTES
from graph_helpers import load_fixture

from assistant_api.graph import service
from assistant_api.graph.outline import count_words
from assistant_api.storage import SessionStore

A1_NEW = "On 4 December, 11 of 38 merchant accounts failed the reconciliation test."
C_NEW = "Support cannot cover a 14 January cutover."
SUPPORT = "Support has no trained cover for the week of 11 January"
DEADLINE = "I need your answer by Friday 18 December so we can rebook the vendor."


def run(coro):
    return asyncio.run(coro)


class Email:
    """The 6.3 session, created as ChatGPT would create it (`channel="model"`)."""

    fixture = "email_atlas"

    def __init__(self, store: SessionStore) -> None:
        self.store = store
        self.result = run(
            service.create_graph(load_fixture(self.fixture), channel="model", store=store)
        )
        self.sid = self.result.summary.session_id
        self.ids = dict(self.result.created)
        graph = self.graph
        self.ids["main"] = next(n.id for n in graph.nodes if n.kind == "main_point")
        self.ids["ask"] = next(n.id for n in graph.nodes if n.kind == "ask")
        deadline = next(
            (n.id for n in graph.nodes if n.kind == "gap" and n.label == "deadline"), None
        )
        if deadline is not None:
            self.ids["deadline"] = deadline

    @property
    def session(self):
        return self.store.get(self.sid)

    @property
    def graph(self):
        return self.session.graph

    @property
    def draft(self):
        return self.session.graph_draft

    def node(self, ref):
        return next(n for n in self.graph.nodes if n.id == self.ids[ref])

    def p(self, ref):
        return {"greeting": "p_greeting", "signoff": "p_signoff"}.get(ref) or f"p_{self.ids[ref]}"

    def change(self, version, *changes, channel="board"):
        return service.change_graph(
            self.sid, version, list(changes), channel=channel, store=self.store
        )

    def update(self, version, scope="stale"):
        return run(service.update_draft(self.sid, version, scope, store=self.store))

    def trace(self, sentence_id=None, text=None):
        return service.trace_sentence(self.sid, sentence_id, text=text, store=self.store)

    def blocks(self):
        """(paragraph ref, start, end, words, text) in document order."""
        draft = self.draft
        names = ("greeting", "signoff", "main", "A", "B", "C", "ask")
        refs = {self.p(r): r for r in names if r in ("greeting", "signoff") or r in self.ids}
        return [
            (
                refs[p.id],
                p.char_start,
                p.char_end,
                count_words(draft.text[p.char_start : p.char_end]),
                draft.text[p.char_start : p.char_end],
            )
            for p in draft.paragraphs
        ]

    def sentence_words(self):
        return [
            s.words
            for p in self.draft.paragraphs
            if p.id not in ("p_greeting", "p_signoff")
            for s in p.sentences
        ]

    def names(self):
        return {v: k for k, v in self.ids.items()}

    def findings(self):
        board = service.load_board(self.sid, store=self.store)
        names = self.names()
        return [(f.code, f.severity, names.get(f.node_id), f.message) for f in board.findings]


class Letter(Email):
    """The 6.4 session: Maya Chen's cover letter, created as ChatGPT would create it."""

    fixture = "cover_letter_halden"


def do_e2(email: Email):
    """E2: reword A1 on the board (version 2), then update the stale paragraph."""
    email.change(1, {"op": "edit", "id": email.ids["A1"], "text": A1_NEW})
    return email.update(2)


def do_e3(email: Email):
    """E3 after E2: reword C, quote the notes under C, fill the deadline (versions 3 to 5)."""
    c = email.ids["C"]
    email.change(2, {"op": "edit", "id": c, "text": C_NEW})
    start = NOTES.index(SUPPORT)
    end = start + len(SUPPORT)
    quote = {
        "source": email.ids["notes"],
        "exact": SUPPORT,
        "prefix": NOTES[start - 2 : start],
        "suffix": NOTES[end : end + 2],
    }
    added = email.change(
        3,
        {"op": "add_evidence", "ref": "support", "text": SUPPORT, "supports": [c], "quote": quote},
    )
    email.ids["support"] = added.created["support"]
    email.change(4, {"op": "fill_gap", "id": email.ids["deadline"], "text": DEADLINE})


L_C_POINT = "I already mentor the engineers around me."
L_B1_LONG = (
    "I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes, "
    "so the routing team had results before the morning shift."
)


def do_c2_steps(letter: Letter):
    """C2 steps 1 to 3 on the board (versions 2 to 4): answer R3, move B3 under it, drop B4."""
    r3 = letter.ids["R3"]
    added = letter.change(
        1,
        {
            "op": "add_point",
            "ref": "C",
            "text": L_C_POINT,
            "parent": letter.ids["main"],
            "addresses": [r3],
        },
    )
    letter.ids["C"] = added.created["C"]
    letter.change(2, {"op": "move", "id": letter.ids["B3"], "to": letter.ids["C"]})
    letter.change(3, {"op": "remove", "id": letter.ids["B4"], "children": "detach"})


def do_c3(letter: Letter):
    """C3 after C2 and its update: lengthen B1 (version 5), then update the stale paragraph."""
    letter.change(4, {"op": "edit", "id": letter.ids["B1"], "text": L_B1_LONG})
    return letter.update(5)
