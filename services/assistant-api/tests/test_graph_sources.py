"""'Copy with sources' and where each source is used (8.5), on the 6.3 email (S10B)."""

from __future__ import annotations

import re

import pytest
from demo_helpers import DEADLINE, SUPPORT, Email, do_e2, do_e3, run
from graph_helpers import load_fixture

from assistant_api.graph import service, sources
from assistant_api.graph.views import SourceUse
from assistant_api.storage import SessionStore

E1_SOURCES = [
    '[1] Cutover notes: "11 of 38 merchant accounts still fail reconciliation"',
    '[2] Cutover notes: "the ledger fix ships on 9 January"',
    '[3] Cutover notes: "Last time that took 6 working days"',
]
BLOCK = "\n\nSources\n"
NUMBER = re.compile(r"\[\d+\]")


@pytest.fixture
def store(tmp_path):
    return SessionStore(tmp_path / "data" / "sessions.json")


@pytest.fixture
def email(store):
    return Email(store)


def split(copied: str) -> tuple[str, list[str]]:
    """The numbered text and the lines of the Sources block."""
    if BLOCK not in copied:
        return copied, []
    text, block = copied.split(BLOCK)
    return text, block.split("\n")


def numbers_after(text: str, sentence: str) -> str:
    """The run of reference numbers right after `sentence` in the numbered text."""
    end = text.index(sentence) + len(sentence)
    return re.match(r"(?:\[\d+\])*", text[end:]).group(0)


def test_e1_numbers_each_quoted_span_in_order_of_first_use(email):
    draft, graph = email.draft, email.graph
    text, block = split(sources.draft_with_sources(draft, graph))

    assert block == E1_SOURCES
    assert [int(n[1:-1]) for n in NUMBER.findall(text)] == [1, 2, 3]
    sentences = {s.node_id: s.selector.exact for p in draft.paragraphs for s in p.sentences}
    assert numbers_after(text, sentences[email.ids["A1"]]) == "[1]"
    assert numbers_after(text, sentences[email.ids["A2"]]) == "[2]"
    assert numbers_after(text, sentences[email.ids["B1"]]) == "[3]"

    # Each listed quote is its source's text at the stored offsets.
    by_label = {s.label: s for s in graph.sources}
    quotes = [n.quote for n in graph.nodes if n.quote is not None]
    for line in block:
        label, exact = re.fullmatch(r'\[\d+\] (.+): "(.*)"', line).groups()
        quote = next(q for q in quotes if q.exact == exact)
        assert by_label[label].text[quote.char_start : quote.char_end] == exact

    # Without the numbers and the block, the copy is the draft exactly.
    assert NUMBER.sub("", text) == draft.text
    # [missing: ...] placeholders stay as they are.
    assert "[missing: deadline]" in text


def test_a_quote_used_twice_keeps_its_number_and_two_quotes_give_two(email):
    draft, graph = email.draft, email.graph
    a1, a2 = email.ids["A1"], email.ids["A2"]

    def with_links(sentence_node: str, evidence: list[str]):
        paragraphs = []
        for p in draft.paragraphs:
            sentences = []
            for s in p.sentences:
                if s.node_id == sentence_node:
                    links = [s.links[0].model_copy(update={"evidence_id": e}) for e in evidence]
                    s = s.model_copy(update={"links": links})
                sentences.append(s)
            paragraphs.append(p.model_copy(update={"sentences": sentences}))
        return draft.model_copy(update={"paragraphs": paragraphs})

    # B1's sentence rests on A1's quote (already [1]) and on its own (new, so [3]).
    changed = with_links(email.ids["B1"], [a1, email.ids["B1"]])
    text, block = split(sources.draft_with_sources(changed, graph))
    sentences = {s.node_id: s.selector.exact for p in draft.paragraphs for s in p.sentences}
    assert numbers_after(text, sentences[email.ids["B1"]]) == "[1][3]"
    assert block == E1_SOURCES
    assert NUMBER.sub("", text) == draft.text

    # A2's sentence resting on A2 then A1 keeps first-use order: A1 is [1] from the sentence before.
    changed = with_links(a2, [a2, a1])
    text, _ = split(sources.draft_with_sources(changed, graph))
    assert numbers_after(text, sentences[a2]) == "[2][1]"


def test_stated_evidence_is_listed_without_a_source(email):
    do_e2(email)
    do_e3(email)
    email.update(5)
    graph = email.graph
    deadline = next(n for n in graph.nodes if n.text == DEADLINE)
    assert deadline.basis == "stated"

    text, block = split(sources.draft_with_sources(email.draft, graph))
    assert block[-2:] == [
        f'[4] Cutover notes: "{SUPPORT}"',
        f'[5] Stated by the writer, no source: "{DEADLINE}"',
    ]
    assert NUMBER.sub("", text) == email.draft.text


def test_a_draft_without_evidence_has_no_sources_block(store):
    payload = load_fixture("email_atlas")
    bare = payload.model_copy(
        update={
            "points": [p.model_copy(update={"evidence": []}) for p in payload.points],
            "ask": payload.ask.model_copy(update={"details": []}),
        }
    )
    result = run(service.create_graph(bare, channel="model", store=store))
    session = store.get(result.summary.session_id)
    copied = sources.draft_with_sources(session.graph_draft, session.graph)
    assert copied == session.graph_draft.text
    assert "Sources" not in copied


def test_source_use_gives_the_6_3_paragraph_labels(email):
    board = service.load_board(email.sid, store=email.store)
    assert board.source_use == {
        email.ids["notes"]: SourceUse(quotes=3, paragraphs=["Paragraph 2 of 5", "Paragraph 3 of 5"])
    }

    # A source with no quote is "Not used yet": no quotes, no paragraphs.
    added = email.change(
        1, {"op": "add_source", "ref": "call", "label": "Call notes", "kind": "notes", "text": "x"}
    )
    board = service.load_board(email.sid, store=email.store)
    assert board.source_use[added.created["call"]] == SourceUse(quotes=0, paragraphs=[])


def test_get_fills_only_what_include_names(email):
    default = service.get(email.sid, store=email.store)
    assert default.summary.session_id == email.sid
    assert default.outline is not None and default.findings is not None
    assert default.graph is None and default.draft is None and default.brief is None
    assert default.draft_with_sources is None

    read = service.get(email.sid, ["draft_with_sources", "graph", "draft"], store=email.store)
    assert read.draft_with_sources == sources.draft_with_sources(email.draft, email.graph)
    assert read.draft == email.draft and read.outline is None and read.findings is None
    # The graph is returned without source texts; sources are listed by id and label.
    assert [(s.id, s.label, s.text) for s in read.graph.sources] == [
        (s.id, s.label, "") for s in email.graph.sources
    ]

    # The brief names the paragraphs still in plain wording; all five are, after create.
    brief = service.get(email.sid, ["brief"], store=email.store).brief
    assert [p.id for p in brief.paragraphs] == [
        p.id for p in email.draft.paragraphs if p.id not in ("p_greeting", "p_signoff")
    ]


def test_get_rejects_an_unknown_include_and_a_plain_session(email, store):
    with pytest.raises(Exception) as bad:
        service.get(email.sid, ["everything"], store=email.store)
    assert getattr(bad.value, "code", None) == "invalid_include"
    with pytest.raises(Exception) as missing:
        service.get("wg_" + "a" * 22, store=store)
    assert getattr(missing.value, "code", None) == "unknown_session"
