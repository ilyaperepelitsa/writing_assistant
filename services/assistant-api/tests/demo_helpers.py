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

    def __init__(self, store: SessionStore) -> None:
        self.store = store
        self.result = run(
            service.create_graph(load_fixture("email_atlas"), channel="model", store=store)
        )
        self.sid = self.result.summary.session_id
        self.ids = dict(self.result.created)
        graph = self.graph
        self.ids["main"] = next(n.id for n in graph.nodes if n.kind == "main_point")
        self.ids["ask"] = next(n.id for n in graph.nodes if n.kind == "ask")
        self.ids["deadline"] = next(
            n.id for n in graph.nodes if n.kind == "gap" and n.label == "deadline"
        )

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
        refs = {self.p(r): r for r in ("greeting", "signoff", "main", "A", "B", "C", "ask")}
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

    def findings(self):
        board = service.load_board(self.sid, store=self.store)
        names = {v: k for k, v in self.ids.items()}
        return [(f.code, f.severity, names.get(f.node_id), f.message) for f in board.findings]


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
