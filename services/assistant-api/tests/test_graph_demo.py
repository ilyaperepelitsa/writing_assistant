"""S10: part 6.3 through `graph/service.py`, before any server exists.

Every string, offset and count below is printed in 6.3; ids are read from `created` and the
server's own gap is found by its label (6.2).
"""

import json

import pytest
from fixtures_text import JOB_POSTING, NOTES, RESUME
from demo_helpers import (
    A1_NEW,
    C_NEW,
    DEADLINE,
    L_B1_LONG,
    L_C_POINT,
    SUPPORT,
    Email,
    Letter,
    do_c2_steps,
    do_e2,
)
from graph_helpers import FIXTURES

from assistant_api.graph import service
from assistant_api.graph.draft import draft_status
from assistant_api.graph.evidence import locator
from assistant_api.graph.findings import summarise
from assistant_api.graph.outline import build_outline
from assistant_api.models import Annotation
from assistant_api.primitives import TextSelector
from assistant_api.storage import SessionStore

GREETING, SIGN_OFF = "Hi Dana,", "Thanks,\nSam"
MAIN = "We should move the Atlas cutover from 14 January to 28 January."
P_A = (
    "The billing data is not ready for a 14 January cutover. In the 4 December test run, 11 of 38 "
    "merchant accounts still failed reconciliation. The vendor's ledger fix ships on 9 January."
)
P_A_E2 = (
    "The billing data is not ready for a 14 January cutover. On 4 December, 11 of 38 merchant "
    "accounts failed the reconciliation test. The vendor's ledger fix ships on 9 January."
)
P_B = (
    "Cutting over on the original date would cost more than waiting [missing: cost of delay]. "
    "The last manual reconciliation took finance 6 working days."
)
P_C = "Customers will not notice the delay."
P_C_E3 = (
    "Support cannot cover a 14 January cutover. "
    "Support has no trained cover for the week of 11 January."
)
P_ASK = "Please approve the 28 January date [missing: deadline]."
P_ASK_E3 = (
    "Please approve the 28 January date. "
    "I need your answer by Friday 18 December so we can rebook the vendor."
)
MISSING_COST = "Missing: cost of delay. What would two more weeks cost?"
MISSING_DEADLINE = "Missing: deadline. By when do you need an answer?"


def check_map(draft):
    """Every stored selector and link still slices its own words out of the text."""
    for p in draft.paragraphs:
        for s in p.sentences:
            sel = s.selector
            assert draft.text[sel.char_start : sel.char_end] == sel.exact
            assert sel.revision_id == draft.revision_id
            for link in s.links:
                assert draft.text[link.char_start : link.char_end] == link.phrase


@pytest.fixture
def store(tmp_path):
    return SessionStore(tmp_path / "sessions.json")


@pytest.fixture
def email(store):
    return Email(store)


E1_BLOCKS = [
    ("greeting", 0, 8, 2, GREETING),
    ("main", 10, 73, 12, MAIN),
    ("A", 75, 258, 33, P_A),
    ("B", 260, 408, 24, P_B),
    ("C", 410, 446, 6, P_C),
    ("ask", 448, 503, 8, P_ASK),
    ("signoff", 505, 516, 2, SIGN_OFF),
]


def test_fixture_text_is_the_61_notes():
    raw = json.loads((FIXTURES / "email_atlas.json").read_text(encoding="utf-8"))
    assert raw["sources"][0]["text"] == NOTES


# E1. What the writer sees first


def test_email_e1(email):
    graph = email.graph
    assert graph.version == 1 and len(graph.sources) == 1
    assert len(graph.nodes) == 10
    relations = sorted(e.relation for e in graph.edges)
    assert relations == ["leads_to", "needs", "needs"] + ["supports"] * 6
    deadline = email.node("deadline")
    assert deadline.producer == "system" and deadline.text == "By when do you need an answer?"

    quotes = {ref: email.node(ref) for ref in ("A1", "A2", "B1")}
    assert {r: (n.basis, locator(n.quote)) for r, n in quotes.items()} == {
        "A1": ("quoted", "chars:73-125"),
        "A2": ("quoted", "chars:141-174"),
        "B1": ("quoted", "chars:295-329"),
    }

    board = service.load_board(email.sid, store=email.store)
    roles = {ref: board.roles[email.ids[ref]] for ref in email.ids if email.ids[ref] in board.roles}
    assert roles == {
        "main": "Opening paragraph",
        "A": "Paragraph 2 of 5",
        "A1": "One sentence in paragraph 2",
        "A2": "One sentence in paragraph 2",
        "B": "Paragraph 3 of 5",
        "B1": "One sentence in paragraph 3",
        "G1": "Placeholder in paragraph 3",
        "C": "Paragraph 4 of 5",
        "ask": "Closing paragraph",
        "deadline": "Placeholder in paragraph 5",
    }
    marks = {ref: board.support[email.ids[ref]] for ref in ("A", "B", "C")}
    assert {r: (s.have, s.open) for r, s in marks.items()} == {
        "A": (2, 0),
        "B": (1, 1),
        "C": (0, 0),
    }
    assert {r: board.status[email.ids[r]] for r in ("A", "B", "C")} == {
        "A": "backed",
        "B": "backed",
        "C": "bare",
    }
    assert board.summary.ask.open == 1

    draft = email.draft
    assert draft.graph_version == 1 and len(draft.text) == 516
    assert email.blocks() == E1_BLOCKS
    assert draft.text == "\n\n".join(text for *_, text in E1_BLOCKS)
    assert [p.writer for p in draft.paragraphs] == ["system"] + ["plain"] * 5 + ["system"]
    assert email.sentence_words() == [12, 11, 14, 8, 15, 9, 6, 8]
    summary = email.result.summary
    assert summary.draft.words == 83 and summary.draft.status == "in_sync"
    assert (summary.draft.target.min, summary.draft.target.max) == (80, 140)
    assert build_outline(graph).planned_words == 83
    check_map(draft)

    assert email.findings() == [
        ("no_support", "problem", "C", "Nothing backs this yet."),
        ("open_gap", "open", "G1", MISSING_COST),
        ("open_gap", "open", "deadline", MISSING_DEADLINE),
    ]
    counts = summary.findings
    assert (counts.problems, counts.open, counts.hints) == (1, 2, 0)

    greeting = email.trace("p_greeting.s1")
    assert (greeting.node, greeting.note) == (None, "Fixed line from Style.")
    bare = email.trace(f"{email.p('C')}.s1")
    assert bare.node.id == email.ids["C"] and bare.note == "Nothing backs this yet."
    assert bare.evidence == []


# E2. Edit a supporting point, update, check


def test_email_e2_one_paragraph_rewritten(email):
    session = email.session
    session.annotations = [
        Annotation(
            selector=TextSelector(
                revision_id=session.revision_id,
                kind="span",
                char_start=10,
                char_end=73,
                exact=MAIN,
            ),
            label="clarity",
            message="A note made on the first draft.",
        )
    ]
    email.store.update_session(email.sid, lambda current: session)
    before = email.draft

    changed = email.change(1, {"op": "edit", "id": email.ids["A1"], "text": A1_NEW})
    assert changed.summary.version == 2
    a1 = email.node("A1")
    assert a1.basis == "quoted" and locator(a1.quote) == "chars:73-125"
    assert "number_not_in_source" not in {f[0] for f in email.findings()}

    status = draft_status(email.graph, email.draft)
    assert status.overall == "out_of_date"
    stale = {
        email.p(r): s
        for r in ("main", "A", "B", "C", "ask")
        for s in [status.paragraphs[email.p(r)]]
    }
    assert stale == {
        email.p("main"): "fresh",
        email.p("A"): "stale",
        email.p("B"): "fresh",
        email.p("C"): "fresh",
        email.p("ask"): "fresh",
    }
    assert changed.out_of_date == ["Paragraph 2 of 5"]
    assert changed.summary.draft.out_of_date == 1 and changed.summary.draft.words == 83
    assert build_outline(email.graph).planned_words == 81

    result = email.update(2)
    update = result.update
    assert update.changed == [email.p("A")]
    assert update.kept == [email.p(r) for r in ("main", "B", "C", "ask")]
    assert update.removed == [] and update.rejected == [] and update.words == 81

    after = email.draft
    assert len(after.text) == 506 and result.text == after.text
    assert email.blocks() == [
        ("greeting", 0, 8, 2, GREETING),
        ("main", 10, 73, 12, MAIN),
        ("A", 75, 248, 31, P_A_E2),
        ("B", 250, 398, 24, P_B),
        ("C", 400, 436, 6, P_C),
        ("ask", 438, 493, 8, P_ASK),
        ("signoff", 495, 506, 2, SIGN_OFF),
    ]
    old = {p.id: p for p in before.paragraphs}
    for p in after.paragraphs:
        if p.id == email.p("A"):
            continue
        assert (
            after.text[p.char_start : p.char_end]
            == before.text[old[p.id].char_start : old[p.id].char_end]
        )
        moved = 10 if old[p.id].char_start > 75 else 0
        assert p.char_start == old[p.id].char_start - moved
    check_map(after)

    session = email.session
    assert session.revision_id == after.revision_id != before.revision_id
    assert after.graph_version == 2 and session.source_markdown == after.text
    assert session.annotations == []
    assert after.previous == {email.p("A"): P_A}

    trace = email.trace(text="On 4 December")
    sentence = next(s for p in after.paragraphs for s in p.sentences if s.id == trace.sentence_id)
    assert (sentence.selector.char_start, sentence.selector.char_end) == (131, 204)
    (link,) = sentence.links
    assert (link.char_start, link.char_end) == (131, 203)
    assert trace.paragraph == "Paragraph 2 of 5"
    assert (trace.node.id, trace.node.kind, trace.node.text) == (
        email.ids["A"],
        "point",
        "The billing data is not ready for a 14 January cutover.",
    )
    (evidence,) = trace.evidence
    assert (evidence.id, evidence.basis, evidence.phrase) == (
        email.ids["A1"],
        "quoted",
        A1_NEW[:-1],
    )
    quote = evidence.quote
    assert (quote.source_label, quote.locator, quote.exact) == (
        "Cutover notes",
        "chars:73-125",
        "11 of 38 merchant accounts still fail reconciliation",
    )
    assert (
        quote.before == "Atlas cutover notes, 7 December\n- Reconciliation test run on 4 December: "
    )
    assert quote.after == (
        ".\n- Vendor says the ledger fix ships on 9 January. No earlier build is available"
    )
    assert trace.added_words == [] and trace.writer == "plain"


def test_email_reorder_keeps_strings(email):
    do_e2(email)
    before = email.draft
    strings = {p.id: before.text[p.char_start : p.char_end] for p in before.paragraphs}

    email.change(2, {"op": "move", "id": email.ids["B"], "first": True})
    status = draft_status(email.graph, email.draft)
    assert status.overall == "reordered"
    assert "stale" not in status.paragraphs.values()

    result = email.update(3)
    assert result.update.changed == []
    after = email.draft
    order = [email.p(r) for r in ("greeting", "main", "B", "A", "C", "ask", "signoff")]
    assert [p.id for p in after.paragraphs] == order
    assert [after.text[p.char_start : p.char_end] for p in after.paragraphs] == [
        strings[pid] for pid in order
    ]
    assert len(after.text) == 506
    check_map(after)


# E3. The missing-support case


def test_email_e3_missing_support_fixed(email):
    do_e2(email)
    c = email.ids["C"]

    email.change(2, {"op": "edit", "id": c, "text": C_NEW})
    assert email.graph.version == 3
    assert draft_status(email.graph, email.draft).paragraphs[email.p("C")] == "stale"
    assert service.load_board(email.sid, store=email.store).status[c] == "bare"

    start = NOTES.index(SUPPORT)
    end = start + len(SUPPORT)
    quoted = email.change(
        3,
        {
            "op": "add_evidence",
            "ref": "support",
            "text": SUPPORT,
            "supports": [c],
            "quote": {
                "source": email.ids["notes"],
                "exact": SUPPORT,
                "prefix": NOTES[start - 2 : start],
                "suffix": NOTES[end : end + 2],
            },
        },
    )
    assert email.graph.version == 4 and quoted.issues == []
    email.ids["support"] = quoted.created["support"]
    support = email.node("support")
    assert support.basis == "quoted" and locator(support.quote) == "chars:333-388"
    assert service.load_board(email.sid, store=email.store).status[c] == "backed"

    email.change(4, {"op": "fill_gap", "id": email.ids["deadline"], "text": DEADLINE})
    graph = email.graph
    filled = email.node("deadline")
    assert graph.version == 5
    assert (filled.kind, filled.basis, filled.text) == ("evidence", "stated", DEADLINE)
    assert [
        (e.source, e.target, e.relation) for e in graph.edges if filled.id in (e.source, e.target)
    ] == [(filled.id, email.ids["ask"], "supports")]
    status = draft_status(graph, email.draft)
    assert status.paragraphs[email.p("ask")] == "stale"
    assert build_outline(graph).planned_words == 105
    assert service.load_board(email.sid, store=email.store).summary.draft.words == 81

    result = email.update(5)
    assert result.update.changed == [email.p("C"), email.p("ask")]
    assert result.update.kept == [email.p(r) for r in ("main", "A", "B")]
    draft = email.draft
    assert len(draft.text) == 619
    assert email.blocks() == [
        ("greeting", 0, 8, 2, GREETING),
        ("main", 10, 73, 12, MAIN),
        ("A", 75, 248, 31, P_A_E2),
        ("B", 250, 398, 24, P_B),
        ("C", 400, 499, 18, P_C_E3),
        ("ask", 501, 606, 20, P_ASK_E3),
        ("signoff", 608, 619, 2, SIGN_OFF),
    ]
    assert result.summary.draft.words == 105
    assert email.sentence_words() == [12, 11, 12, 8, 15, 9, 7, 11, 6, 14]
    check_map(draft)

    assert email.findings() == [("open_gap", "open", "G1", MISSING_COST)]
    counts = summarise(service.load_board(email.sid, store=email.store).findings)
    assert (counts.problems, counts.open, counts.hints) == (0, 1, 0)

    trace = email.trace(text="trained cover")
    sentence = next(s for p in draft.paragraphs for s in p.sentences if s.id == trace.sentence_id)
    assert (sentence.selector.char_start, sentence.selector.char_end) == (443, 499)
    assert (trace.node.id, trace.node.kind) == (c, "point")
    (evidence,) = trace.evidence
    assert (evidence.id, evidence.basis) == (email.ids["support"], "quoted")
    assert (evidence.quote.source_label, evidence.quote.locator, evidence.quote.exact) == (
        "Cutover notes",
        "chars:333-388",
        SUPPORT,
    )

    deadline = email.trace(text="18 December")
    assert (deadline.node.id, deadline.node.kind) == (email.ids["ask"], "ask")
    (detail,) = deadline.evidence
    assert (detail.id, detail.basis, detail.note, detail.quote) == (
        email.ids["deadline"],
        "stated",
        "You said this",
        None,
    )


# What must not happen: the model fills a hole from nowhere


def test_invented_quote_is_unconfirmed(email):
    c = email.ids["C"]
    result = email.change(
        1,
        {
            "op": "add_evidence",
            "ref": "invented",
            "text": "Customers were told about the new date in November.",
            "supports": [c],
            "quote": {"source": email.ids["notes"], "exact": "customers were told in November"},
        },
        channel="model",
    )
    invented = result.created["invented"]
    assert [(i.code, i.node_id) for i in result.issues] == [("quote_not_found", invented)]
    node = next(n for n in email.graph.nodes if n.id == invented)
    assert (node.basis, node.quote) == ("unconfirmed", None)
    board = service.load_board(email.sid, store=email.store)
    assert board.status[c] == "open"
    assert (board.support[c].have, board.support[c].open) == (0, 1)
    assert all(
        invented not in u.evidence_ids and u.node_id != invented
        for p in board.outline.paragraphs
        for u in p.units
    )

    email.update(2, "all")
    draft = email.draft
    for p in draft.paragraphs:
        for s in p.sentences:
            assert s.node_id != invented
            assert invented not in {k.evidence_id for k in s.links}


def test_ambiguous_quote_is_refused(email):
    result = email.change(
        1,
        {
            "op": "add_evidence",
            "ref": "vague",
            "text": "It all happens in January.",
            "supports": [email.ids["C"]],
            "quote": {"source": email.ids["notes"], "exact": "January"},
        },
        channel="model",
    )
    vague = result.created["vague"]
    assert [(i.code, i.node_id) for i in result.issues] == [("quote_ambiguous", vague)]
    node = next(n for n in email.graph.nodes if n.id == vague)
    assert (node.basis, node.quote) == ("unconfirmed", None)


# ---------------------------------------------------------------------------------------------
# S16: part 6.4, the cover letter. Maya Chen's resume backs two of the posting's three needs.

L_GREETING, L_SIGN_OFF = "Dear Hiring Manager,", "Sincerely,\nMaya Chen"
L_MAIN = (
    "I am a strong fit for the Senior Data Engineer role at Halden Energy [missing: why Halden]."
)
L_A = (
    "I have spent seven years building production data pipelines. "
    "I have been a data engineer at Brightline Logistics since 2019."
)
L_B_START = "I have used Spark and Airflow on the pipelines I own. "
L_B1 = "I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes."
L_B2 = "I moved 120 scheduled jobs from cron to Airflow."
L_B3 = "I mentored 4 junior engineers, and two were promoted to mid-level."
L_B = f"{L_B_START}{L_B1} {L_B2} {L_B3}"
L_B_C2 = f"{L_B_START}{L_B1} {L_B2}"
L_B_C3 = f"{L_B_START}{L_B1_LONG} {L_B2}"
L_C = f"{L_C_POINT} {L_B3}"
L_CLOSE = "I would welcome a conversation about how I can help your forecasting team."
B4_TEXT = "I led a team of 6 engineers."
MISSING_WHY = "Missing: why Halden. Why this company?"
UNANSWERED = "No point answers this yet."
SUGGESTED = "ChatGPT suggested this. Confirm it or remove it."

C1_BLOCKS = [
    ("greeting", 0, 20, 3, L_GREETING),
    ("main", 22, 113, 17, L_MAIN),
    ("A", 115, 239, 20, L_A),
    ("B", 241, 506, 49, L_B),
    ("ask", 508, 582, 13, L_CLOSE),
    ("signoff", 584, 604, 3, L_SIGN_OFF),
]


@pytest.fixture
def letter(store):
    return Letter(store)


def test_fixture_text_is_the_61_posting_and_resume():
    raw = json.loads((FIXTURES / "cover_letter_halden.json").read_text(encoding="utf-8"))
    assert [s["text"] for s in raw["sources"]] == [JOB_POSTING, RESUME]
    assert [s["label"] for s in raw["sources"]] == ["Job posting", "Resume"]


def test_cover_letter_c1(letter):
    graph = letter.graph
    assert graph.version == 1 and len(graph.sources) == 2 and len(graph.nodes) == 13
    relations = sorted(e.relation for e in graph.edges)
    assert relations == ["addresses"] * 2 + ["leads_to", "needs"] + ["supports"] * 7
    assert [n.text for n in graph.nodes if n.kind == "gap"] == ["Why this company?"]
    assert not any(n.label == "deadline" for n in graph.nodes)

    quotes = {ref: letter.node(ref) for ref in ("R1", "R2", "R3", "A1", "B1", "B2", "B3")}
    assert {r: (n.basis, locator(n.quote)) for r, n in quotes.items()} == {
        "R1": ("quoted", "chars:199-242"),
        "R2": ("quoted", "chars:246-288"),
        "R3": ("quoted", "chars:292-346"),
        "A1": ("quoted", "chars:10-59"),
        "B1": ("quoted", "chars:109-148"),
        "B2": ("quoted", "chars:152-197"),
        "B3": ("quoted", "chars:201-260"),
    }
    b4 = letter.node("B4")
    assert (b4.text, b4.basis, b4.quote) == (B4_TEXT, "unconfirmed", None)

    board = service.load_board(letter.sid, store=letter.store)
    roles = {
        ref: board.roles[letter.ids[ref]] for ref in letter.ids if letter.ids[ref] in board.roles
    }
    assert roles == {
        "main": "Opening paragraph",
        "G1": "Placeholder in paragraph 1",
        "A": "Paragraph 2 of 4",
        "A1": "One sentence in paragraph 2",
        "B": "Paragraph 3 of 4",
        "B1": "One sentence in paragraph 3",
        "B2": "One sentence in paragraph 3",
        "B3": "One sentence in paragraph 3",
        "B4": "Waiting for you to confirm",
        "R1": "Answered in paragraph 2",
        "R2": "Answered in paragraph 3",
        "R3": "Not answered yet",
        "ask": "Closing paragraph",
    }
    marks = {ref: board.support[letter.ids[ref]] for ref in ("A", "B")}
    assert {r: (s.have, s.open) for r, s in marks.items()} == {"A": (1, 0), "B": (3, 1)}
    assert {r: board.status[letter.ids[r]] for r in ("A", "B", "R1", "R2", "R3")} == {
        "A": "backed",
        "B": "backed",
        "R1": "answered",
        "R2": "answered",
        "R3": "unanswered",
    }

    draft = letter.draft
    assert draft.graph_version == 1 and len(draft.text) == 604
    assert letter.blocks() == C1_BLOCKS
    assert draft.text == "\n\n".join(text for *_, text in C1_BLOCKS)
    assert [p.writer for p in draft.paragraphs] == ["system"] + ["plain"] * 4 + ["system"]
    assert letter.sentence_words() == [17, 9, 11, 11, 18, 9, 11, 13]
    summary = letter.result.summary
    assert summary.draft.words == 99 and summary.draft.status == "in_sync"
    assert (summary.draft.target.min, summary.draft.target.max) == (100, 160)
    assert build_outline(graph).planned_words == 99
    assert B4_TEXT not in draft.text
    check_map(draft)

    # 6.4 lists the four by code; within a severity they follow the graph's node order.
    assert letter.findings() == [
        ("requirement_unaddressed", "problem", "R3", UNANSWERED),
        ("open_gap", "open", "G1", MISSING_WHY),
        ("unconfirmed_evidence", "open", "B4", SUGGESTED),
        ("length_under", "hint", None, "99 words; the style asks for 100 to 160."),
    ]
    counts = summary.findings
    assert (counts.problems, counts.open, counts.hints) == (1, 2, 1)
    assert counts.by_code == {
        "requirement_unaddressed": 1,
        "unconfirmed_evidence": 1,
        "open_gap": 1,
        "length_under": 1,
    }


def test_cover_letter_c2_requirement_answered(letter):
    r3, main = letter.ids["R3"], letter.ids["main"]

    # 1. "+ Add a point" on R3's row: a new paragraph, and the problem moves to the point.
    added = letter.change(
        1, {"op": "add_point", "ref": "C", "text": L_C_POINT, "parent": main, "addresses": [r3]}
    )
    letter.ids["C"] = added.created["C"]
    c = letter.ids["C"]
    assert letter.graph.version == 2
    board = service.load_board(letter.sid, store=letter.store)
    assert (board.status[r3], board.status[c]) == ("claimed", "bare")
    assert (board.roles[letter.ids["A"]], board.roles[letter.ids["B"]], board.roles[c]) == (
        "Paragraph 2 of 5",
        "Paragraph 3 of 5",
        "Paragraph 4 of 5",
    )
    status = draft_status(letter.graph, letter.draft)
    assert status.paragraphs[letter.p("A")] == "fresh"  # labels are not in the fingerprint
    assert status.paragraphs[letter.p("B")] == "fresh"
    assert status.paragraphs[letter.p("C")] == "new"
    codes = [(f.code, letter.names().get(f.node_id)) for f in board.findings]
    assert ("no_support", "C") in codes
    assert not any(code == "requirement_unaddressed" for code, _ in codes)

    # 2. "Move under..." on B3, choose C: C is backed, R3 is answered, and B is stale.
    letter.change(2, {"op": "move", "id": letter.ids["B3"], "to": c})
    assert letter.graph.version == 3
    board = service.load_board(letter.sid, store=letter.store)
    assert (board.status[r3], board.status[c], board.status[letter.ids["B"]]) == (
        "answered",
        "backed",
        "backed",
    )
    assert board.roles[r3] == "Answered in paragraph 4"
    status = draft_status(letter.graph, letter.draft)
    assert status.paragraphs[letter.p("B")] == "stale"
    assert status.paragraphs[letter.p("A")] == "fresh"

    # 3. "Remove" on B4: unconfirmed evidence is in no paragraph, so no paragraph changes status.
    before = dict(status.paragraphs)
    letter.change(3, {"op": "remove", "id": letter.ids["B4"], "children": "detach"})
    assert letter.graph.version == 4
    assert all(n.id != letter.ids["B4"] for n in letter.graph.nodes)
    assert draft_status(letter.graph, letter.draft).paragraphs == before

    # 4. The length bar reads "99 words, 106 after update"; then "Update draft".
    assert build_outline(letter.graph).planned_words == 106
    assert service.load_board(letter.sid, store=letter.store).summary.draft.words == 99
    result = letter.update(4)
    assert result.update.changed == [letter.p("B"), letter.p("C")]
    assert result.update.kept == [letter.p(r) for r in ("main", "A", "ask")]
    draft = letter.draft
    assert len(draft.text) == 647
    assert letter.blocks() == [
        ("greeting", 0, 20, 3, L_GREETING),
        ("main", 22, 113, 17, L_MAIN),
        ("A", 115, 239, 20, L_A),
        ("B", 241, 439, 38, L_B_C2),
        ("C", 441, 549, 18, L_C),
        ("ask", 551, 625, 13, L_CLOSE),
        ("signoff", 627, 647, 3, L_SIGN_OFF),
    ]
    assert result.summary.draft.words == 106
    assert letter.sentence_words() == [17, 9, 11, 11, 18, 9, 7, 11, 13]
    check_map(draft)

    assert letter.findings() == [("open_gap", "open", "G1", MISSING_WHY)]
    counts = summarise(service.load_board(letter.sid, store=letter.store).findings)
    assert (counts.problems, counts.open, counts.hints) == (0, 1, 0)

    # The mentoring sentence joins a line of the resume to a line of the posting.
    trace = letter.trace(text="promoted to mid-level")
    sentence = next(s for p in draft.paragraphs for s in p.sentences if s.id == trace.sentence_id)
    assert (sentence.selector.char_start, sentence.selector.char_end) == (483, 549)
    assert (trace.node.id, trace.node.kind) == (c, "point")
    (evidence,) = trace.evidence
    assert (evidence.id, evidence.basis) == (letter.ids["B3"], "quoted")
    assert (evidence.quote.source_label, evidence.quote.locator, evidence.quote.exact) == (
        "Resume",
        "chars:201-260",
        "Mentored 4 junior engineers; two were promoted to mid-level",
    )
    (need,) = trace.requirements
    assert (need.id, need.text) == (r3, "Experience leading a small team or mentoring engineers.")
    assert (need.quote.source_label, need.quote.locator, need.quote.exact) == (
        "Job posting",
        "chars:292-346",
        "Experience leading a small team or mentoring engineers",
    )


def test_cover_letter_c2_confirm_makes_the_suggestion_the_writers(letter):
    """The other way out for B4: she did lead a team of six, so "Confirm" makes it hers."""
    b4 = letter.ids["B4"]
    letter.change(1, {"op": "confirm", "id": b4})
    node = letter.node("B4")
    assert (node.basis, node.quote) == ("stated", None)
    board = service.load_board(letter.sid, store=letter.store)
    assert (board.support[letter.ids["B"]].have, board.support[letter.ids["B"]].open) == (4, 0)
    assert not any(f.code == "unconfirmed_evidence" for f in board.findings)
    result = letter.update(2)
    assert result.update.changed == [letter.p("B")]
    assert B4_TEXT in letter.draft.text
    trace = letter.trace(text="team of 6")
    (evidence,) = trace.evidence
    assert (evidence.id, evidence.basis, evidence.note, evidence.quote) == (
        b4,
        "stated",
        "You said this",
        None,
    )


def test_cover_letter_c3_long_sentence_hint(letter):
    do_c2_steps(letter)
    letter.update(4)
    b1 = letter.ids["B1"]

    letter.change(4, {"op": "edit", "id": b1, "text": L_B1_LONG})
    assert letter.graph.version == 5
    node = letter.node("B1")
    assert (node.basis, locator(node.quote)) == ("quoted", "chars:109-148")
    assert draft_status(letter.graph, letter.draft).paragraphs[letter.p("B")] == "stale"
    assert build_outline(letter.graph).planned_words == 116
    assert service.load_board(letter.sid, store=letter.store).summary.draft.words == 106

    result = letter.update(5)
    assert result.update.changed == [letter.p("B")]
    assert result.update.kept == [letter.p(r) for r in ("main", "A", "C", "ask")]
    draft = letter.draft
    assert len(draft.text) == 705
    assert letter.blocks() == [
        ("greeting", 0, 20, 3, L_GREETING),
        ("main", 22, 113, 17, L_MAIN),
        ("A", 115, 239, 20, L_A),
        ("B", 241, 497, 48, L_B_C3),
        ("C", 499, 607, 18, L_C),
        ("ask", 609, 683, 13, L_CLOSE),
        ("signoff", 685, 705, 3, L_SIGN_OFF),
    ]
    assert result.summary.draft.words == 116
    assert letter.sentence_words() == [17, 9, 11, 11, 28, 9, 7, 11, 13]
    check_map(draft)

    found = [(code, severity, message) for code, severity, _, message in letter.findings()]
    assert found == [
        ("open_gap", "open", MISSING_WHY),
        ("sentence_out_of_range", "hint", "28 words; the style asks for 6 to 24."),
    ]
    counts = summarise(service.load_board(letter.sid, store=letter.store).findings)
    assert (counts.problems, counts.open, counts.hints) == (0, 1, 1)

    trace = letter.trace(text="routing team")
    sentence = next(s for p in draft.paragraphs for s in p.sentences if s.id == trace.sentence_id)
    assert (sentence.selector.char_start, sentence.selector.char_end) == (295, 448)
    assert (trace.node.id, trace.node.kind) == (letter.ids["B"], "point")
    (evidence,) = trace.evidence
    assert (evidence.id, evidence.basis) == (b1, "quoted")
    quote = evidence.quote
    assert (quote.source_label, quote.locator, quote.exact) == (
        "Resume",
        "chars:109-148",
        "runtime fell from 6 hours to 50 minutes",
    )
    assert quote.before == (
        "htline Logistics, 2019 to 2026\n- Rebuilt the nightly routing pipeline in Spark; "
    )
    assert (
        quote.after
        == ".\n- Moved 120 scheduled jobs from cron to Airflow.\n- Mentored 4 junior engineers"
    )
    (need,) = trace.requirements
    assert need.text == "Hands-on experience with Spark and Airflow."
    assert (need.quote.source_label, need.quote.locator) == ("Job posting", "chars:246-288")
