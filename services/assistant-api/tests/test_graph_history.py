"""Version history (8.4): checkpoints, compare, restore and names, on the 6.3 email (S10A)."""

from __future__ import annotations

import json

import pytest
from demo_helpers import A1_NEW, C_NEW, Email, do_e2

from assistant_api.graph import history, service
from assistant_api.graph.draft import body_words
from assistant_api.graph.rules import GraphError
from assistant_api.storage import SessionStore

P_A = (
    "The billing data is not ready for a 14 January cutover. In the 4 December test run, 11 of 38 "
    "merchant accounts still failed reconciliation. The vendor's ledger fix ships on 9 January."
)
P_A_E2 = (
    "The billing data is not ready for a 14 January cutover. On 4 December, 11 of 38 merchant "
    "accounts failed the reconciliation test. The vendor's ledger fix ships on 9 January."
)
# The 8.4 word diff of paragraph 2, E1 to E2: four removed runs and three added runs.
RUNS_A = [
    ("same", "The billing data is not ready for a 14 January cutover. "),
    ("removed", "In the"),
    ("added", "On"),
    ("same", " 4 "),
    ("removed", "December test run,"),
    ("added", "December,"),
    ("same", " 11 of 38 merchant accounts "),
    ("removed", "still "),
    ("same", "failed "),
    ("removed", "reconciliation."),
    ("added", "the reconciliation test."),
    ("same", " The vendor's ledger fix ships on 9 January."),
]


@pytest.fixture
def store(tmp_path):
    return SessionStore(tmp_path / "data" / "sessions.json")


@pytest.fixture
def email(store):
    return Email(store)


def read(email: Email, **kwargs):
    return service.history(email.sid, store=email.store, **kwargs)


def entries(email: Email):
    return [(e.seq, e.cause, e.channel, e.graph_version) for e in read(email).entries]


def checkpoints(email: Email) -> dict[int, history.Checkpoint]:
    return history.load(email.store.path.parent, email.session).checkpoints


def lines(email: Email) -> list[dict]:
    path = history.history_path(email.store.path.parent, email.sid)
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]


def joined(runs, keep: str) -> str:
    return "".join(r.text for r in runs if r.op in ("same", keep))


def draft_text_of(cp: history.Checkpoint) -> str:
    assert cp.draft is not None
    return cp.draft.text


def check_join(compare: history.HistoryCompare, a: history.Checkpoint, b: history.Checkpoint):
    """Both 8.4 properties, for every paragraph that has runs."""
    older = {p.id: draft_text_of(a)[p.char_start : p.char_end] for p in a.draft.paragraphs}
    newer = {p.id: draft_text_of(b)[p.char_start : p.char_end] for p in b.draft.paragraphs}
    for p in compare.paragraphs:
        if p.change == "unchanged":
            assert p.runs == []
            continue
        assert joined(p.runs, "removed") == older.get(p.paragraph_id, "")
        assert joined(p.runs, "added") == newer.get(p.paragraph_id, "")


def test_create_changes_and_a_draft_update_are_checkpoints_1_to_4(email):
    assert entries(email) == [(1, "create", "model", 1)]
    email.change(1, {"op": "edit", "id": email.ids["A1"], "text": A1_NEW})
    email.change(2, {"op": "edit", "id": email.ids["C"], "text": C_NEW})
    email.update(3)

    assert entries(email) == [
        (4, "draft", "server", 3),
        (3, "change", "board", 3),
        (2, "change", "board", 2),
        (1, "create", "model", 1),
    ]
    read_back = read(email)
    assert read_back.session_id == email.sid and read_back.current_seq == 4
    assert email.session.history_seq == 4
    summaries = [e.summary for e in read_back.entries]
    assert summaries == [
        "Paragraphs 2 and 4 of 5 rewritten.",
        "1 point edited.",
        "1 detail edited.",
        "Created with 3 points. First draft, 83 words.",
    ]
    assert [e.words for e in read_back.entries] == [body_words(email.draft), 83, 83, 83]
    cps = checkpoints(email)
    assert [cps[s].ops for s in (2, 3, 4)] == [["edit"], ["edit"], []]
    assert cps[4].revision_id == email.session.revision_id
    assert cps[4].draft is not None and cps[4].draft.previous == {}
    assert cps[4].graph_hash == history.graph_hash(email.graph)
    assert [line["type"] for line in lines(email)] == ["checkpoint"] * 4

    # The newest-first list is cut at `limit`.
    assert [e.seq for e in read(email, limit=2).entries] == [4, 3]


def test_rejected_change_sets_add_no_checkpoint(email):
    with pytest.raises(GraphError) as missing:
        email.change(1, {"op": "edit", "id": "pt_nothere", "text": "Anything."})
    with pytest.raises(GraphError) as stale:
        email.change(7, {"op": "edit", "id": email.ids["A1"], "text": A1_NEW})
    assert stale.value.code == "version_conflict" and missing.value.code != "version_conflict"
    assert entries(email) == [(1, "create", "model", 1)]
    assert email.session.history_seq == 1 and len(lines(email)) == 1


def test_compare_e1_to_e2_has_one_rewritten_paragraph(email):
    old_a1 = email.node("A1").text
    do_e2(email)
    read_back = read(email, compare_from=1)
    compare = read_back.compare
    assert compare is not None and (compare.from_seq, compare.to_seq) == (1, 3)

    assert [(p.label, p.change) for p in compare.paragraphs] == [
        ("Paragraph 1 of 5", "unchanged"),
        ("Paragraph 2 of 5", "rewritten"),
        ("Paragraph 3 of 5", "unchanged"),
        ("Paragraph 4 of 5", "unchanged"),
        ("Paragraph 5 of 5", "unchanged"),
    ]
    rewritten = compare.paragraphs[1]
    assert rewritten.paragraph_id == email.p("A")
    assert [(r.op, r.text) for r in rewritten.runs] == RUNS_A
    assert joined(rewritten.runs, "removed") == P_A
    assert joined(rewritten.runs, "added") == P_A_E2

    assert [(n.id, n.kind, n.change, n.before, n.after) for n in compare.nodes] == [
        (email.ids["A1"], "evidence", "edited", old_a1, A1_NEW)
    ]
    assert compare.nodes[0].thread == email.node("A1").thread
    assert compare.edges_added == [] and compare.edges_removed == [] and compare.style == []
    assert compare.words == (83, 81)
    assert compare.summary == "1 detail edited. 1 paragraph rewritten, 4 unchanged."

    # compare_to names the later version; both join properties hold for every pair.
    cps = checkpoints(email)
    for a, b in ((1, 2), (1, 3), (2, 3), (3, 1)):
        pair = read(email, compare_from=a, compare_to=b).compare
        assert (pair.from_seq, pair.to_seq) == (a, b)
        check_join(pair, cps[a], cps[b])
    assert read(email, compare_from=1, compare_to=2).compare.paragraphs[1].change == "unchanged"


def test_word_runs_rebuild_both_texts_exactly():
    pairs = [
        ("", "One new line."),
        ("Gone now.", ""),
        ("Two  spaces\nand a break.", "Two spaces\n\nand a longer break here."),
        ("Same text.", "Same text."),
    ]
    for old, new in pairs:
        runs = history.word_runs(old, new)
        assert joined(runs, "removed") == old and joined(runs, "added") == new
        ops = [r.op for r in runs]
        assert all(a != b for a, b in zip(ops, ops[1:], strict=False) if "same" in (a, b))


def disjoint(words: int) -> tuple[str, str]:
    """Two texts with no word in common: only the spaces match, which is difflib's cubic case."""
    return " ".join(f"a{i}" for i in range(words)), " ".join(f"b{i}" for i in range(words))


def test_word_runs_stop_at_the_budget_and_still_rebuild_both_texts():
    old, new = disjoint(300)
    runs = history.word_runs(old, new)
    assert [(r.op, r.text) for r in runs] == [("removed", old), ("added", new)]

    # Past the budget the common start and end are kept and the middle is replaced whole.
    runs = history.word_runs(f"Dear Dana, {old} Thank you.", f"Dear Dana, {new} Thank you.")
    assert [(r.op, r.text) for r in runs] == [
        ("same", "Dear Dana, "),
        ("removed", old),
        ("added", new),
        ("same", " Thank you."),
    ]


def test_a_long_edited_paragraph_keeps_its_word_level_runs():
    words = [f"w{i}" for i in range(400)]
    edited = [f"x{i}" if i % 40 == 7 else w for i, w in enumerate(words)]
    old, new = " ".join(words), " ".join(edited)
    runs = history.word_runs(old, new)
    assert joined(runs, "removed") == old and joined(runs, "added") == new
    assert [r.text for r in runs if r.op == "removed"] == [f"w{i}" for i in range(7, 400, 40)]
    assert [r.text for r in runs if r.op == "added"] == [f"x{i}" for i in range(7, 400, 40)]


def test_one_compare_shares_one_diff_budget():
    budget = history.DiffBudget()
    history.word_runs(*disjoint(300), budget)
    runs = history.word_runs("a b c d e", "a X c Y e", budget)
    assert [(r.op, r.text) for r in runs] == [
        ("same", "a "),
        ("removed", "b c d"),
        ("added", "X c Y"),
        ("same", " e"),
    ]
    fresh = history.word_runs("a b c d e", "a X c Y e")
    assert [r.op for r in fresh] == ["same", "removed", "added", "same", "removed", "added", "same"]


def test_restore_checkpoint_1_after_e2(email):
    e1_text = email.draft.text
    do_e2(email)
    e2_text, e2_revision = email.draft.text, email.session.revision_id

    result = service.restore(email.sid, 1, 2, channel="board", store=email.store)
    session = email.session
    cps = checkpoints(email)
    assert session.graph.version == 3
    assert history.graph_hash(session.graph) == cps[1].graph_hash
    assert result.text == e1_text == session.source_markdown == session.graph_draft.text
    assert session.graph_draft.previous == {email.p("A"): P_A_E2}
    assert session.revision_id == session.graph_draft.revision_id != e2_revision
    assert result.update.revision_id == session.revision_id
    assert result.update.changed == [email.p("A")] and result.update.words == 83
    for paragraph in session.graph_draft.paragraphs:
        for sentence in paragraph.sentences:
            selector = sentence.selector
            assert selector.revision_id == session.revision_id
            assert e1_text[selector.char_start : selector.char_end] == selector.exact

    newest = read(email).entries[0]
    assert (newest.seq, newest.cause, newest.channel, newest.restored_from) == (
        4,
        "restore",
        "board",
        1,
    )
    assert newest.summary == "Restored version 1." and newest.graph_version == 3

    # A restore is itself a version, so it is undone the same way.
    service.restore(email.sid, 3, 3, store=email.store)
    assert email.draft.text == e2_text and email.graph.version == 4
    assert [e.cause for e in read(email).entries][:2] == ["restore", "restore"]


def test_restore_brings_back_the_snapshot_sources(email):
    email.change(
        1, {"op": "add_source", "ref": "extra", "label": "Call notes", "kind": "notes", "text": "x"}
    )
    assert len(email.graph.sources) == 2
    service.restore(email.sid, 1, 2, store=email.store)
    assert [s.label for s in email.graph.sources] == [
        s.label for s in checkpoints(email)[1].graph.sources
    ]
    assert len(checkpoints(email)[2].graph.sources) == 2


def test_restoring_the_current_state_is_already_current(email):
    with pytest.raises(GraphError) as first:
        service.restore(email.sid, 1, 1, store=email.store)
    do_e2(email)
    with pytest.raises(GraphError) as latest:
        service.restore(email.sid, 3, 2, store=email.store)
    assert first.value.code == latest.value.code == "already_current"
    assert email.session.history_seq == 3


def test_unknown_checkpoint_and_version_conflict(email):
    for call in (
        lambda: service.restore(email.sid, 9, 1, store=email.store),
        lambda: service.restore(email.sid, 0, 1, store=email.store),
        lambda: read(email, compare_from=9),
        lambda: read(email, compare_from=1, compare_to=9),
        lambda: service.name_version(email.sid, 9, "Sent", store=email.store),
    ):
        with pytest.raises(GraphError) as error:
            call()
        assert error.value.code == "unknown_checkpoint"
    with pytest.raises(GraphError) as stale:
        service.restore(email.sid, 1, 4, store=email.store)
    assert stale.value.code == "version_conflict"
    assert email.session.history_seq == 1


def test_labels_are_stored_replaced_and_removed(email):
    def label():
        return {e.seq: e.label for e in read(email).entries}[1]

    named = service.name_version(email.sid, 1, "  Sent to Dana  ", store=email.store)
    assert named.entries[0].label == "Sent to Dana" == label()
    service.name_version(email.sid, 1, "Final", store=email.store)
    assert label() == "Final"
    service.name_version(email.sid, 1, "", store=email.store)
    assert label() is None
    service.name_version(email.sid, 1, "x" * 40, store=email.store)
    assert label() == "x" * 40
    with pytest.raises(GraphError) as long:
        service.name_version(email.sid, 1, "x" * 41, store=email.store)
    assert long.value.code == "label_too_long" and label() == "x" * 40

    # Naming adds label lines and no checkpoint.
    assert email.session.history_seq == 1
    assert [line["type"] for line in lines(email)] == ["checkpoint"] + ["label"] * 4


def test_orphan_line_is_ignored_then_replaced(email):
    path = history.history_path(email.store.path.parent, email.sid)
    orphan = lines(email)[0] | {"seq": 2, "summary": "An orphan."}
    with path.open("a", encoding="utf-8") as handle:
        handle.write(json.dumps(orphan) + "\n")
    assert entries(email) == [(1, "create", "model", 1)] and read(email).current_seq == 1
    with pytest.raises(GraphError):
        service.restore(email.sid, 2, 1, store=email.store)

    email.change(1, {"op": "edit", "id": email.ids["A1"], "text": A1_NEW})
    assert entries(email) == [(2, "change", "board", 2), (1, "create", "model", 1)]
    assert read(email).entries[0].summary == "1 detail edited."
    assert [line["seq"] for line in lines(email)] == [1, 2, 2]


def test_session_written_before_history_starts_at_1(email):
    def strip(payload):
        payload[email.sid].pop("history_seq")

    email.store.transaction(strip)
    history.history_path(email.store.path.parent, email.sid).unlink()
    assert email.session.history_seq == 0
    assert read(email).current_seq == 0 and read(email).entries == []

    email.change(1, {"op": "edit", "id": email.ids["A1"], "text": A1_NEW})
    assert entries(email) == [(1, "change", "board", 2)]
    assert email.session.history_seq == 1


def test_only_graph_session_ids_become_paths(tmp_path, store):
    for bad in ("../sessions", "wg_short", "session_abc", "wg_" + "a" * 21 + "/"):
        with pytest.raises(GraphError) as error:
            history.history_path(tmp_path, bad)
        assert error.value.code == "unknown_session"
    with pytest.raises(GraphError) as error:
        service.history("../sessions", store=store)
    assert error.value.code == "unknown_session"
    assert history.history_path(tmp_path, "wg_" + "A-_9" * 5 + "ab").name.endswith(".jsonl")
