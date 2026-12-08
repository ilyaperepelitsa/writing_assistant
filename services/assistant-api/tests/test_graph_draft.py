"""S8: the stored draft, its status, the update, reconcile after outside edits, and tracing."""

import asyncio

import pytest
from graph_helpers import E1_TEXTS, GraphBuilder, e1_like

from assistant_api.graph.compose import PlainComposer, build_brief
from assistant_api.graph.draft import (
    assemble,
    draft_status,
    edited_by_hand,
    reconcile,
    regenerate,
    trace_node,
    trace_sentence,
)
from assistant_api.graph.evidence import make_quote_ref, make_source
from assistant_api.graph.findings import compute_findings, summarise
from assistant_api.graph.ops import apply_changes
from assistant_api.graph.outline import build_outline
from assistant_api.graph.rules import GraphError

E1_RANGES = [(0, 8), (10, 73), (75, 258), (260, 408), (410, 446), (448, 503), (505, 516)]
E1_SENTENCE_WORDS = [12, 11, 14, 8, 15, 9, 6, 8]
A1_OLD = "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation."
A1_NEW = "On 4 December, 11 of 38 merchant accounts failed the reconciliation test."
FIXED = ("p_greeting", "p_signoff")


def run(coro):
    return asyncio.run(coro)


def change(graph, *changes):
    new, _ = apply_changes(graph, list(changes), expected_version=graph.version, channel="board")
    return new


def find(graph, text):
    return next(n.id for n in graph.nodes if n.text == text)


def e1_graph():
    b, a, pb, c = e1_like()
    return b.build(), b, a, pb, c


def body_ids(b, a, pb, c):
    return [f"p_{b.main}", f"p_{a}", f"p_{pb}", f"p_{c}", f"p_{b.ask}"]


def para(draft, pid):
    return next(p for p in draft.paragraphs if p.id == pid)


def para_text(draft, pid):
    p = para(draft, pid)
    return draft.text[p.char_start : p.char_end]


def check_map(draft):
    """Every slice equals what the map says it is (3.4 step 5)."""
    for p in draft.paragraphs:
        assert 0 <= p.char_start <= p.char_end <= len(draft.text)
        for s in p.sentences:
            if s.link_lost:
                continue
            sel = s.selector
            assert draft.text[sel.char_start : sel.char_end] == sel.exact
            assert (sel.kind, sel.paragraph_id, sel.sentence_id) == ("sentence", p.id, s.id)
            assert sel.revision_id == draft.revision_id
            assert p.char_start <= sel.char_start <= sel.char_end <= p.char_end
            for link in s.links:
                assert draft.text[link.char_start : link.char_end] == link.phrase


class CountingComposer:
    name = "plain"

    def __init__(self):
        self.calls: list[list[str]] = []

    async def compose(self, brief):
        self.calls.append([p.id for p in brief.paragraphs])
        return await PlainComposer().compose(brief)


class UnbackedNumberComposer:
    """Adds a number nothing in the graph holds, so the validator rejects every paragraph."""

    name = "openai"

    async def compose(self, brief):
        out = await PlainComposer().compose(brief)
        for paragraph in out:
            first = paragraph.sentences[0]
            first.text = first.text[:-1] + " by 99 percent."
        return out


class AddedWordComposer:
    name = "host"

    async def compose(self, brief):
        out = await PlainComposer().compose(brief)
        for paragraph in out:
            first = paragraph.sentences[0]
            first.text = "Sadly, " + first.text[0].lower() + first.text[1:]
        return out


# Assembly and the first draft (3.4, 6.3)


def test_first_draft_matches_e1_offsets_words_and_findings():
    g, b, a, pb, c = e1_graph()
    draft, update = run(regenerate(g, None))
    assert draft.text == "\n\n".join(["Hi Dana,", *E1_TEXTS, "Thanks,\nSam"])
    assert len(draft.text) == 516
    assert [(p.char_start, p.char_end) for p in draft.paragraphs] == E1_RANGES
    assert [p.id for p in draft.paragraphs] == ["p_greeting", *body_ids(b, a, pb, c), "p_signoff"]
    assert [p.writer for p in draft.paragraphs] == ["system"] + ["plain"] * 5 + ["system"]
    words = [s.words for p in draft.paragraphs if p.id not in FIXED for s in p.sentences]
    assert words == E1_SENTENCE_WORDS
    assert update.words == 83
    assert update.changed == body_ids(b, a, pb, c)
    assert update.kept == [] and update.removed == [] and update.rejected == []
    assert update.revision_id == draft.revision_id and draft.graph_version == g.version
    counts = summarise(update.findings)
    assert (counts.problems, counts.open, counts.hints) == (1, 2, 0)
    check_map(draft)


def test_sentences_are_joined_by_one_space_and_links_slice_to_their_phrase():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    p_a = para(draft, f"p_{a}")
    starts = [s.selector.char_start for s in p_a.sentences]
    ends = [s.selector.char_end for s in p_a.sentences]
    assert starts[0] == 75 and ends[-1] == 258
    assert [s - e for s, e in zip(starts[1:], ends[:-1], strict=True)] == [1, 1]
    assert [s.id for s in p_a.sentences] == [f"p_{a}.s1", f"p_{a}.s2", f"p_{a}.s3"]
    a1 = find(g, A1_OLD)
    assert p_a.sentences[1].node_id == a1
    (link,) = p_a.sentences[1].links
    assert (link.evidence_id, link.phrase) == (a1, A1_OLD[:-1])
    assert draft.text[link.char_start : link.char_end] == A1_OLD[:-1]
    gap_b = next(n.id for n in g.nodes if n.kind == "gap" and n.label == "cost of delay")
    assert para(draft, f"p_{pb}").sentences[0].placeholders == [gap_b]
    assert para(draft, "p_signoff").sentences[0].node_id is None
    check_map(draft)


def test_assemble_lays_out_bullets_as_lines_after_the_lead_sentences():
    b = GraphBuilder(greeting="Hi,", sign_off="Thanks,")
    p = b.point("Three things changed.")
    b.evidence("The calendar says so.", p)
    d1 = b.point("The date moved", p, doc_role="bullet")
    b.point("The owner changed", p, doc_role="bullet")
    g = b.build()
    outline = build_outline(g)
    composed = run(PlainComposer().compose(build_brief(g, outline)))
    draft = assemble(outline, composed, revision_id="rev_test", graph_version=g.version)
    assert para_text(draft, f"p_{p}") == (
        "Three things changed. The calendar says so.\n- The date moved.\n- The owner changed."
    )
    bullet = next(s for s in para(draft, f"p_{p}").sentences if s.node_id == d1)
    assert bullet.selector.exact == "The date moved."
    assert "\n\n" not in para_text(draft, f"p_{p}")
    assert draft.revision_id == "rev_test"
    check_map(draft)


# Status (3.5)


def test_status_none_then_in_sync_then_out_of_date_after_an_edit_to_a_written_unit():
    g, b, a, pb, c = e1_graph()
    assert draft_status(g, None).overall == "none"
    draft, _ = run(regenerate(g, None))
    status = draft_status(g, draft)
    assert status.overall == "in_sync"
    assert set(status.paragraphs.values()) == {"fresh"}
    g2 = change(g, {"op": "edit", "id": find(g, A1_OLD), "text": A1_NEW})
    status = draft_status(g2, draft)
    assert status.overall == "out_of_date"
    assert {k for k, v in status.paragraphs.items() if v != "fresh"} == {f"p_{a}"}
    assert status.paragraphs[f"p_{a}"] == "stale"


def test_a_sibling_move_is_reordered_and_the_update_only_reassembles():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    g2 = change(g, {"op": "move", "id": c, "first": True})
    assert draft_status(g2, draft).overall == "reordered"
    composer = CountingComposer()
    new, update = run(regenerate(g2, draft, composer=composer))
    assert composer.calls == []
    assert update.changed == [] and update.rejected == []
    assert update.kept == [f"p_{b.main}", f"p_{c}", f"p_{a}", f"p_{pb}", f"p_{b.ask}"]
    assert new.text.split("\n\n")[2] == "Customers will not notice the delay."
    assert new.revision_id != draft.revision_id
    assert draft_status(g2, new).overall == "in_sync"
    check_map(new)


def test_a_paragraph_is_new_when_its_owner_appears_and_removed_when_it_goes():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    g2 = change(g, {"op": "add_point", "text": "The support team agrees.", "parent": b.main})
    d = find(g2, "The support team agrees.")
    status = draft_status(g2, draft)
    assert status.paragraphs[f"p_{d}"] == "new" and status.overall == "out_of_date"
    g3 = change(g, {"op": "remove", "id": c})
    status = draft_status(g3, draft)
    assert status.paragraphs[f"p_{c}"] == "removed" and status.overall == "out_of_date"
    composer = CountingComposer()
    new, update = run(regenerate(g3, draft, composer=composer))
    assert composer.calls == []
    assert update.removed == [f"p_{c}"] and update.changed == []
    assert "Customers will not notice" not in new.text
    check_map(new)


@pytest.mark.parametrize(
    "edit",
    [
        {"op": "set_style", "style": {"brief": "Short and direct."}},
        {"op": "set_style", "style": {"person": "first_plural"}},
        {"op": "set_style", "style": {"target_words": {"min": 70, "max": 150}}},
        {"op": "set_document", "reader": "Dana, the finance lead"},
    ],
)
def test_a_document_field_change_makes_every_body_paragraph_stale(edit):
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    status = draft_status(change(g, edit), draft)
    assert {k: v for k, v in status.paragraphs.items() if k not in FIXED} == {
        pid: "stale" for pid in body_ids(b, a, pb, c)
    }
    assert status.paragraphs["p_greeting"] == status.paragraphs["p_signoff"] == "fresh"


def test_a_greeting_change_touches_that_line_only_and_is_never_listed():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    g2 = change(g, {"op": "set_style", "style": {"greeting": "Hello Dana,"}})
    status = draft_status(g2, draft)
    assert {k for k, v in status.paragraphs.items() if v != "fresh"} == {"p_greeting"}
    composer = CountingComposer()
    new, update = run(regenerate(g2, draft, composer=composer))
    assert composer.calls == []
    assert update.changed == [] and update.kept == body_ids(b, a, pb, c)
    assert new.text.startswith("Hello Dana,\n\nWe should move")
    assert draft_status(g2, new).overall == "in_sync"
    _, everything = run(regenerate(g2, new, scope="all"))
    for listed in (everything.changed, everything.kept, everything.removed):
        assert not set(listed) & set(FIXED)
    with pytest.raises(GraphError) as err:
        run(regenerate(g2, new, scope=["p_greeting"]))
    assert err.value.code == "unknown_paragraph"


# The update (3.5, E2)


def test_e2_update_rewrites_only_the_stale_paragraph_and_keeps_the_rest_byte_for_byte():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    g2 = change(g, {"op": "edit", "id": find(g, A1_OLD), "text": A1_NEW})
    composer = CountingComposer()
    new, update = run(regenerate(g2, draft, composer=composer))
    assert composer.calls == [[f"p_{a}"]]
    others = [pid for pid in body_ids(b, a, pb, c) if pid != f"p_{a}"]
    assert update.changed == [f"p_{a}"] and update.kept == others
    assert update.removed == [] and update.rejected == []
    assert update.words == 81 and len(new.text) == 506
    p_a = para(new, f"p_{a}")
    assert (p_a.char_start, p_a.char_end) == (75, 248)
    assert sum(s.words for s in p_a.sentences) == 31
    for pid in [*others, *FIXED]:
        assert para_text(new, pid) == para_text(draft, pid)
        assert para(new, pid).composed_at == para(draft, pid).composed_at
    assert new.previous == {f"p_{a}": para_text(draft, f"p_{a}")}
    assert update.revision_id == new.revision_id != draft.revision_id
    assert draft_status(g2, new).overall == "in_sync"
    check_map(new)


def test_a_rejected_paragraph_keeps_its_old_text_and_stays_stale():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    g2 = change(g, {"op": "edit", "id": find(g, A1_OLD), "text": A1_NEW})
    new, update = run(regenerate(g2, draft, composer=UnbackedNumberComposer()))
    assert [r.id for r in update.rejected] == [f"p_{a}"]
    assert {e.code for e in update.rejected[0].errors} == {"number_not_backed"}
    assert update.changed == [] and f"p_{a}" not in update.kept
    assert new.text == draft.text and new.revision_id == draft.revision_id
    assert draft_status(g2, new).paragraphs[f"p_{a}"] == "stale"
    g3 = change(g, {"op": "add_point", "text": "The support team agrees.", "parent": b.main})
    new, update = run(regenerate(g3, draft, composer=UnbackedNumberComposer()))
    d = find(g3, "The support team agrees.")
    assert [r.id for r in update.rejected] == [f"p_{d}"]
    assert all(p.id != f"p_{d}" for p in new.paragraphs)
    assert draft_status(g3, new).paragraphs[f"p_{d}"] == "new"


def test_scope_all_rewrites_every_body_paragraph_and_unknown_ids_are_refused():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    composer = CountingComposer()
    new, update = run(regenerate(g, draft, scope="all", composer=composer))
    assert composer.calls == [body_ids(b, a, pb, c)]
    assert update.changed == body_ids(b, a, pb, c) and update.kept == []
    assert new.text == draft.text and new.revision_id == draft.revision_id
    with pytest.raises(GraphError) as err:
        run(regenerate(g, draft, scope=["p_nope"]))
    assert err.value.code == "unknown_paragraph"


# Text changed outside the graph (3.5)


def test_reconcile_marks_link_lost_and_manual_and_the_next_update_with_the_id_restores_it():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    edited = draft.text.replace("will not notice", "will barely notice")
    assert edited_by_hand(draft, edited) and not edited_by_hand(draft, draft.text)
    assert not edited_by_hand(None, edited)
    seen = reconcile(draft, edited, "rev_outside")
    assert seen.text == edited and seen.revision_id == "rev_outside"
    p_c = para(seen, f"p_{c}")
    assert p_c.writer == "manual" and [s.link_lost for s in p_c.sentences] == [True]
    assert para_text(seen, f"p_{c}") == "Customers will barely notice the delay."
    assert (p_c.char_start, p_c.char_end) == (410, 449)
    assert (para(seen, f"p_{b.ask}").char_start, len(seen.text)) == (451, 519)
    assert all(p.writer != "manual" for p in seen.paragraphs if p.id != f"p_{c}")
    check_map(seen)
    lost = [f for f in compute_findings(g, draft=seen) if f.code == "link_lost"]
    assert [(f.severity, f.paragraph_id, f.sentence_id) for f in lost] == [
        ("hint", f"p_{c}", f"p_{c}.s1")
    ]
    assert lost[0].message == (
        "This sentence was edited outside the graph and can no longer be traced."
    )
    trace = trace_sentence(g, seen, f"p_{c}.s1")
    assert trace.note == "Edited outside the graph. Update the draft to restore the link."

    composer = CountingComposer()
    kept, update = run(regenerate(g, seen, composer=composer))
    assert composer.calls == []
    assert [(r.id, [e.code for e in r.errors]) for r in update.rejected] == [
        (f"p_{c}", ["edited_by_hand"])
    ]
    assert kept.text == edited and para(kept, f"p_{c}").sentences[0].link_lost

    restored, update = run(regenerate(g, kept, scope=[f"p_{c}"]))
    assert update.changed == [f"p_{c}"] and update.rejected == []
    assert restored.text == draft.text
    assert para(restored, f"p_{c}").writer == "plain"
    assert not any(s.link_lost for p in restored.paragraphs for s in p.sentences)
    assert not [f for f in compute_findings(g, draft=restored) if f.code == "link_lost"]
    check_map(restored)


def test_a_paragraph_added_by_hand_joins_the_one_before_it_and_survives_an_update():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    extra = "Finance has signed off on the plan."
    p_a_text = para_text(draft, f"p_{a}")
    edited = draft.text.replace(p_a_text, p_a_text + "\n\n" + extra)
    seen = reconcile(draft, edited, "rev_outside")
    p_a = para(seen, f"p_{a}")
    assert p_a.writer == "manual" and not any(s.link_lost for s in p_a.sentences)
    assert para_text(seen, f"p_{a}") == p_a_text + "\n\n" + extra
    check_map(seen)
    g2 = change(g, {"op": "edit", "id": c, "text": "Customers will not see the change"})
    new, update = run(regenerate(g2, seen))
    assert update.changed == [f"p_{c}"]
    assert [r.id for r in update.rejected] == [f"p_{a}"]
    assert extra in new.text
    check_map(new)


# Tracing (3.6)


def test_trace_by_id_gives_the_point_its_stated_evidence_and_the_paragraph_label():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    trace = trace_sentence(g, draft, f"p_{a}.s1")
    assert trace.sentence == "The billing data is not ready for a 14 January cutover."
    assert trace.paragraph == "Paragraph 2 of 5" and trace.writer == "plain"
    assert (trace.node.id, trace.node.kind, trace.node.status) == (a, "point", "backed")
    assert trace.node.becomes == "Paragraph 2 of 5" and trace.node.thread == 1
    a1, a2 = find(g, A1_OLD), find(g, "The vendor's ledger fix ships on 9 January.")
    assert [(e.id, e.basis, e.phrase, e.note, e.quote) for e in trace.evidence] == [
        (a1, "stated", None, "You said this", None),
        (a2, "stated", None, "You said this", None),
    ]
    assert trace.note is None and trace.gaps == [] and trace.added_words == []
    own = trace_sentence(g, draft, f"p_{a}.s2")
    assert [(e.id, e.phrase) for e in own.evidence] == [(a1, A1_OLD[:-1])]
    # A sentence written from evidence shows the point it backs (3.6 table, 6.3 E2).
    assert (own.node.id, own.node.kind, own.node.status) == (a, "point", "backed")
    assert own.paragraph == "Paragraph 2 of 5" and own.note is None


def test_trace_honest_texts_for_a_bare_point_a_placeholder_and_a_fixed_line():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    bare = trace_sentence(g, draft, f"p_{c}.s1")
    assert bare.note == "Nothing backs this yet." and bare.evidence == []
    assert bare.node.status == "bare"
    gap = trace_sentence(g, draft, f"p_{pb}.s1")
    assert gap.gaps == ["What would two more weeks cost?"]
    fixed = trace_sentence(g, draft, "p_signoff.s1")
    assert fixed.note == "Fixed line from Style." and fixed.node is None
    assert (fixed.paragraph, fixed.sentence, fixed.writer) == ("Sign-off", "Thanks,\nSam", "system")
    assert trace_sentence(g, draft, "p_greeting.s1").paragraph == "Greeting"


def test_trace_by_fragment_must_match_one_sentence():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    assert trace_sentence(g, draft, text="6 working days").sentence_id == f"p_{pb}.s2"
    with pytest.raises(GraphError) as err:
        trace_sentence(g, draft, text="28 January")
    assert err.value.code == "sentence_ambiguous"
    assert f"p_{b.main}.s1" in err.value.message and f"p_{b.ask}.s1" in err.value.message
    with pytest.raises(GraphError) as err:
        trace_sentence(g, draft, text="Mars")
    assert err.value.code == "sentence_not_found"
    with pytest.raises(GraphError) as err:
        trace_sentence(g, draft, "p_nope.s1")
    assert err.value.code == "sentence_not_found"


def test_trace_shows_the_quote_in_context_the_requirement_and_added_words():
    notes = (
        ("x" * 100)
        + " The pipeline runtime fell from 6 hours to 50 minutes last spring. "
        + ("y" * 100)
    )
    b = GraphBuilder("cover_letter", greeting="Dear team,", sign_off="Sincerely,")
    source = make_source("Resume", "resume", notes, added_by="writer")
    b.graph.sources.append(source)
    need = b.requirement("Hands-on experience with Spark")
    p = b.point("I have used Spark on the pipelines I own.", addresses=[need])
    ref = make_quote_ref(source, "runtime fell from 6 hours to 50 minutes")
    ev = b.evidence("I cut the runtime from 6 hours to 50 minutes.", p, basis="quoted", quote=ref)
    g = b.build()
    draft, _ = run(regenerate(g, None, composer=AddedWordComposer()))
    trace = trace_sentence(g, draft, f"p_{p}.s1")
    assert [r.text for r in trace.requirements] == ["Hands-on experience with Spark"]
    assert trace.added_words == ["Sadly"] and trace.writer == "host"
    (evidence,) = trace.evidence
    assert (evidence.id, evidence.basis, evidence.note) == (ev, "quoted", None)
    q = evidence.quote
    assert (q.source_label, q.exact) == ("Resume", "runtime fell from 6 hours to 50 minutes")
    assert q.locator == f"chars:{ref.char_start}-{ref.char_end}"
    assert q.before == notes[ref.char_start - 80 : ref.char_start]
    assert q.after == notes[ref.char_end : ref.char_end + 80]


def test_trace_node_returns_the_sentences_written_from_it_and_those_that_link_it():
    g, b, a, pb, c = e1_graph()
    draft, _ = run(regenerate(g, None))
    a1 = find(g, A1_OLD)
    point = trace_node(g, draft, a)
    assert [s.id for s in point.written] == [f"p_{a}.s1"] and point.linked == []
    evidence = trace_node(g, draft, a1)
    assert [s.id for s in evidence.written] == [f"p_{a}.s2"]
    assert [(s.id, s.phrase) for s in evidence.linked] == [(f"p_{a}.s2", A1_OLD[:-1])]
    with pytest.raises(GraphError) as err:
        trace_node(g, draft, "pt_nope")
    assert err.value.code == "unknown_node"


# Findings that need the draft or the outline (2.9)


@pytest.mark.parametrize(
    ("style", "code", "message"),
    [
        ({"target_words": {"min": 100, "max": 160}}, "length_under", "83 words; the style asks for 100 to 160."),
        ({"target_words": {"min": 20, "max": 60}}, "length_over", "83 words; the style asks for 20 to 60."),
    ],
)  # fmt: skip
def test_draft_length_findings(style, code, message):
    g, *_ = e1_graph()
    g2 = change(g, {"op": "set_style", "style": style})
    _, update = run(regenerate(g2, None))
    found = [f for f in update.findings if f.code in ("length_under", "length_over")]
    assert [(f.code, f.severity, f.message) for f in found] == [(code, "hint", message)]
    assert not [f for f in compute_findings(g2) if f.code == code]


def test_sentence_out_of_range_names_each_long_sentence():
    g, b, a, pb, c = e1_graph()
    g2 = change(g, {"op": "set_style", "style": {"words_per_sentence": {"min": 6, "max": 12}}})
    _, update = run(regenerate(g2, None))
    found = [f for f in update.findings if f.code == "sentence_out_of_range"]
    assert [(f.sentence_id, f.message) for f in found] == [
        (f"p_{a}.s2", "14 words; the style asks for 6 to 12."),
        (f"p_{pb}.s1", "15 words; the style asks for 6 to 12."),
    ]
    assert {f.severity for f in found} == {"hint"}


def test_over_budget_and_too_many_paragraphs_come_from_the_outline():
    g, b, a, pb, c = e1_graph()
    g2 = change(g, {"op": "set_style", "style": {"paragraphs_max": 4}})
    (too_many,) = [f for f in compute_findings(g2) if f.code == "too_many_paragraphs"]
    assert (too_many.severity, too_many.message) == (
        "hint",
        "5 paragraphs; the style asks for at most 4.",
    )
    assert not [f for f in compute_findings(g) if f.code == "too_many_paragraphs"]
    b2 = GraphBuilder()
    p = b2.point("The plan has four risks.")
    for i in range(4):
        b2.evidence(f"Risk number {i + 1} is real.", p)
    found = [f for f in compute_findings(b2.build()) if f.code == "over_budget"]
    assert [(f.severity, f.node_id, f.paragraph_id, f.message) for f in found] == [
        ("hint", p, f"p_{p}", "5 things to say and room for 4 sentences.")
    ]
