import pytest
from fixtures_text import JOB_POSTING, NOTES
from graph_helpers import GraphBuilder

from assistant_api.graph.evidence import make_quote_ref, text_sha256
from assistant_api.graph.ops import apply_changes
from assistant_api.graph.rules import GraphError, GraphIndex, validate_graph

LEDGER = "the ledger fix ships on 9 January"


def helper():
    """Main, ask, one source, two points (one with evidence), one gap on the main point."""
    b = GraphBuilder()
    b.source("Cutover notes", NOTES)
    src = b.graph.sources[0]
    p1 = b.point("The billing data is not ready.")
    e1 = b.evidence("Eleven of 38 accounts still fail.", p1)
    p2 = b.point("The fix lands too late.")
    e2 = b.evidence(
        "The vendor fix ships on 9 January.",
        p2,
        basis="quoted",
        quote=make_quote_ref(src, LEDGER),
    )
    gap = b.gap(b.main, "cost of delay", "What does a week of delay cost?")
    g = b.build()
    ids = dict(main=b.main, ask=b.ask, p1=p1, e1=e1, p2=p2, e2=e2, gap=gap, src=src.id)
    return g, ids


def apply(g, changes, channel="model"):
    return apply_changes(g, changes, expected_version=g.version, channel=channel)


def node(g, node_id):
    return next(n for n in g.nodes if n.id == node_id)


def has_edge(g, source, target, relation):
    return any(
        e.source == source and e.target == target and e.relation == relation for e in g.edges
    )


def fails(g, changes, code, channel="model"):
    before = g.model_copy(deep=True)
    with pytest.raises(GraphError) as err:
        apply(g, changes, channel)
    assert err.value.code == code, str(err.value)
    assert g == before
    return err.value


# The 6.5 row, one test per sentence.


def test_version_goes_up_by_one_per_accepted_change_set():
    g, ids = helper()
    assert g.version == 1
    new, result = apply(
        g,
        [
            {"op": "add_point", "text": "Support has no cover.", "parent": ids["main"]},
            {"op": "edit", "id": ids["p1"], "text": "Billing data is not ready."},
            {"op": "set_document", "title": "Move the Atlas cutover"},
        ],
    )
    assert new.version == 2 and result.version == 2
    assert g.version == 1  # the input is untouched


def test_stale_expected_version_is_version_conflict():
    g, ids = helper()
    new, _ = apply(g, [{"op": "set_document", "reader": "Dana Okafor, VP Operations"}])
    with pytest.raises(GraphError) as err:
        apply_changes(
            new, [{"op": "set_document", "title": "x"}], expected_version=1, channel="model"
        )
    assert err.value.code == "version_conflict"
    assert str(err.value) == "version_conflict: expected 1, current 2"


def test_change_set_with_one_bad_change_changes_nothing():
    g, ids = helper()
    err = fails(
        g,
        [
            {"op": "edit", "id": ids["p1"], "text": "Changed."},
            {"op": "edit", "id": "pt_doesnotexist", "text": "Nope."},
        ],
        "unknown_node",
    )
    assert err.index == 1


def test_ref_made_in_a_set_can_be_used_later_in_the_same_set():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {"op": "add_source", "ref": "notes2", "label": "Chat", "kind": "chat", "text": NOTES},
            {"op": "add_point", "ref": "p", "text": "Support has no cover.", "parent": ids["main"]},
            {
                "op": "add_evidence",
                "ref": "ev",
                "text": "No trained cover that week.",
                "supports": ["p"],
                "quote": {
                    "source": "notes2",
                    "exact": "Support has no trained cover for the week of 11 January",
                },
            },
        ],
    )
    assert set(result.created) == {"notes2", "p", "ev"}
    assert result.created["p"].startswith("pt_") and result.created["ev"].startswith("ev_")
    assert result.created["notes2"].startswith("src_")
    ev = node(new, result.created["ev"])
    assert ev.basis == "quoted" and ev.quote.source_id == result.created["notes2"]
    assert has_edge(new, result.created["ev"], result.created["p"], "supports")


def test_fill_gap_keeps_the_id_and_turns_needs_into_supports():
    g, ids = helper()
    new, _ = apply(g, [{"op": "fill_gap", "id": ids["gap"], "text": "About 6 working days."}])
    filled = node(new, ids["gap"])
    assert filled.kind == "evidence" and filled.label == "cost of delay"
    assert filled.text == "About 6 working days."
    assert filled.basis == "unconfirmed" and filled.producer == "model"
    assert not has_edge(new, ids["main"], ids["gap"], "needs")
    assert has_edge(new, ids["gap"], ids["main"], "supports")
    assert validate_graph(new) == []


def test_fill_gap_with_a_quote_is_quoted():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {
                "op": "fill_gap",
                "id": ids["gap"],
                "text": "Last time hand reconciliation took 6 working days.",
                "quote": {"source": ids["src"], "exact": "Last time that took 6 working days"},
            }
        ],
    )
    assert node(new, ids["gap"]).basis == "quoted" and result.issues == []


def test_confirm_from_the_model_channel_is_not_allowed_here():
    g, ids = helper()
    g2, _ = apply(g, [{"op": "edit", "id": ids["e1"], "text": "Eleven accounts fail."}])
    assert node(g2, ids["e1"]).basis == "unconfirmed"
    fails(g2, [{"op": "confirm", "id": ids["e1"]}], "not_allowed_here", channel="model")
    g3, _ = apply(g2, [{"op": "confirm", "id": ids["e1"]}], channel="board")
    assert node(g3, ids["e1"]).basis == "stated"


def test_editing_quoted_evidence_keeps_quote_and_basis():
    g, ids = helper()
    quote = node(g, ids["e2"]).quote
    new, _ = apply(g, [{"op": "edit", "id": ids["e2"], "text": "The fix only ships on 9 January."}])
    e2 = node(new, ids["e2"])
    assert e2.basis == "quoted" and e2.quote == quote and e2.producer == "model"


def test_model_edit_of_stated_evidence_makes_it_unconfirmed():
    g, ids = helper()
    new, _ = apply(g, [{"op": "edit", "id": ids["e1"], "text": "Eleven accounts fail."}])
    assert node(new, ids["e1"]).basis == "unconfirmed"
    board, _ = apply(g, [{"op": "edit", "id": ids["e1"], "text": "Eleven fail."}], "board")
    assert node(board, ids["e1"]).basis == "stated" and node(board, ids["e1"]).producer == "writer"


def test_remove_with_detach_leaves_children_unplaced():
    g, ids = helper()
    g1, result = apply(
        g, [{"op": "add_point", "ref": "c", "text": "Eleven accounts fail.", "parent": ids["p1"]}]
    )
    child = result.created["c"]
    new, _ = apply(g1, [{"op": "remove", "id": ids["p1"], "children": "detach"}])
    left = {n.id for n in new.nodes}
    assert ids["p1"] not in left and {ids["e1"], child} <= left
    index = GraphIndex(new)
    assert not index.is_placed(ids["e1"]) and not index.is_placed(child)
    assert all(ids["p1"] not in (e.source, e.target) for e in new.edges)
    assert validate_graph(new) == []


def test_remove_with_delete_removes_the_subtree():
    g, ids = helper()
    g1, result = apply(
        g,
        [
            {"op": "add_point", "ref": "c", "text": "Eleven accounts fail.", "parent": ids["p1"]},
            {"op": "add_gap", "ref": "q", "on": "c", "label": "count", "question": "How many?"},
            # Evidence homed elsewhere that also supports p1 survives, minus that edge.
            {"op": "connect", "source": ids["e2"], "target": ids["p1"], "relation": "supports"},
        ],
    )
    new, _ = apply(g1, [{"op": "remove", "id": ids["p1"], "children": "delete"}])
    left = {n.id for n in new.nodes}
    assert not {ids["p1"], ids["e1"], result.created["c"], result.created["q"]} & left
    assert ids["e2"] in left and not has_edge(new, ids["e2"], ids["p1"], "supports")
    assert validate_graph(new) == []


def test_twenty_one_changes_is_too_many_changes():
    g, ids = helper()
    twenty = [{"op": "set_document", "reader": f"Reader {i}"} for i in range(20)]
    new, _ = apply(g, twenty)
    assert new.reader == "Reader 19"
    fails(g, [*twenty, {"op": "set_document", "title": "x"}], "too_many_changes")


# Each operation's happy path.


def test_add_source_hashes_the_text_and_sets_added_by_from_the_channel():
    g, _ = helper()
    new, result = apply(
        g,
        [
            {
                "op": "add_source",
                "ref": "s",
                "label": "Job posting",
                "kind": "job_posting",
                "text": JOB_POSTING,
            }
        ],
        channel="board",
    )
    src = next(s for s in new.sources if s.id == result.created["s"])
    assert src.text_sha256 == text_sha256(JOB_POSTING) and src.added_by == "writer"


def test_add_source_over_20000_characters_is_source_too_long():
    g, _ = helper()
    fails(
        g,
        [{"op": "add_source", "label": "Big", "kind": "notes", "text": "x" * 20_001}],
        "source_too_long",
    )


def test_add_point_with_addresses_after_and_style():
    b = GraphBuilder("cover_letter")
    rq = b.requirement("5+ years building production data pipelines.")
    first = b.point("I build pipelines.")
    second = b.point("I lead teams.")
    g = b.build()
    new, result = apply(
        g,
        [
            {
                "op": "add_point",
                "ref": "p",
                "text": "I have run production pipelines for seven years.",
                "parent": b.main,
                "after": first,
                "addresses": [rq],
                "doc_role": "paragraph",
                "label": "Experience",
                "style": {"sentences": {"min": 2, "max": 3}, "note": "lead with the number"},
            }
        ],
    )
    p = node(new, result.created["p"])
    assert has_edge(new, p.id, b.main, "supports") and has_edge(new, p.id, rq, "addresses")
    assert [node(new, i).position for i in (first, p.id, second)] == [0, 1, 2]
    assert p.style.sentences.max == 3 and p.label == "Experience" and p.doc_role == "paragraph"
    assert p.thread == 3 and p.producer == "model"


def test_add_point_with_text_over_600_characters_is_text_too_long():
    g, ids = helper()
    fails(g, [{"op": "add_point", "text": "x" * 601, "parent": ids["main"]}], "text_too_long")


def test_sixth_top_level_point_fails_with_too_many_threads():
    g, ids = helper()
    adds = [{"op": "add_point", "text": f"Reason {i}.", "parent": ids["main"]} for i in range(3)]
    new, _ = apply(g, adds)
    err = fails(
        new, [{"op": "add_point", "text": "Reason six.", "parent": ids["main"]}], "too_many_threads"
    )
    assert err.index == 0


def test_add_evidence_with_a_good_quote_is_quoted():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {
                "op": "add_evidence",
                "ref": "e",
                "text": "Eleven of 38 merchant accounts still fail.",
                "supports": [ids["p1"]],
                "quote": {
                    "source": ids["src"],
                    "exact": "11 of 38 merchant accounts still fail reconciliation",
                },
            }
        ],
    )
    e = node(new, result.created["e"])
    assert e.basis == "quoted" and (e.quote.char_start, e.quote.char_end) == (73, 125)
    assert result.issues == []


def test_add_evidence_with_a_bad_quote_succeeds_as_unconfirmed_with_an_issue():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {
                "op": "add_evidence",
                "ref": "e",
                "text": "Customers will not notice.",
                "supports": [ids["p1"]],
                "quote": {"source": ids["src"], "exact": "customers will not notice"},
            },
            {
                "op": "add_evidence",
                "ref": "j",
                "text": "It is in January.",
                "supports": [ids["p2"]],
                "quote": {"source": ids["src"], "exact": "January"},
            },
        ],
    )
    assert new.version == 2
    for ref, code, index in (("e", "quote_not_found", 0), ("j", "quote_ambiguous", 1)):
        n = node(new, result.created[ref])
        assert n.basis == "unconfirmed" and n.quote is None
        assert [(i.code, i.node_id, i.change) for i in result.issues if i.node_id == n.id] == [
            (code, n.id, index)
        ]


def test_quote_copied_across_a_line_break_still_matches():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {
                "op": "add_evidence",
                "ref": "e",
                "text": "No earlier build exists.",
                "supports": [ids["p2"]],
                "quote": {"source": ids["src"], "exact": "No earlier build is available. - If we"},
            }
        ],
    )
    e = node(new, result.created["e"])
    assert e.basis == "quoted" and e.quote.exact == "No earlier build is available.\n- If we"


def test_quote_into_an_unknown_source_is_an_issue_not_a_failure():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {
                "op": "add_evidence",
                "ref": "e",
                "text": "x",
                "supports": [ids["p1"]],
                "quote": {"source": "src_missing", "exact": "x"},
            }
        ],
    )
    assert node(new, result.created["e"]).basis == "unconfirmed"
    assert [i.code for i in result.issues] == ["quote_not_found"]


def test_producer_and_basis_come_from_the_channel_not_the_payload():
    g, ids = helper()
    evidence = {"op": "add_evidence", "ref": "e", "text": "A fact.", "supports": [ids["p1"]]}
    model, r1 = apply(g, [evidence], "model")
    board, r2 = apply(g, [evidence], "board")
    assert (node(model, r1.created["e"]).producer, node(model, r1.created["e"]).basis) == (
        "model",
        "unconfirmed",
    )
    assert (node(board, r2.created["e"]).producer, node(board, r2.created["e"]).basis) == (
        "writer",
        "stated",
    )
    for forged in ({"producer": "writer"}, {"basis": "stated"}):
        fails(g, [{**evidence, **forged}], "invalid_change")


def test_add_requirement_and_add_gap():
    b = GraphBuilder("cover_letter")
    b.source("Job posting", JOB_POSTING, kind="job_posting")
    src = b.graph.sources[0].id
    g = b.build()
    new, result = apply(
        g,
        [
            {
                "op": "add_requirement",
                "ref": "r",
                "text": "Spark and Airflow.",
                "quote": {"source": src, "exact": "Hands-on experience with Spark and Airflow"},
            },
            {
                "op": "add_gap",
                "ref": "g",
                "on": b.ask,
                "label": "start date",
                "question": "When can you start?",
            },
        ],
    )
    r = node(new, result.created["r"])
    gap = node(new, result.created["g"])
    assert r.kind == "requirement" and r.basis == "quoted" and r.id.startswith("rq_")
    assert gap.kind == "gap" and gap.text == "When can you start?" and gap.label == "start date"
    assert has_edge(new, b.ask, gap.id, "needs")


def test_edit_label_role_quote_and_clear_quote():
    g, ids = helper()
    new, result = apply(
        g,
        [
            {"op": "edit", "id": ids["p1"], "label": "Billing", "doc_role": "sentence"},
            {
                "op": "edit",
                "id": ids["e1"],
                "quote": {
                    "source": ids["src"],
                    "exact": "11 of 38 merchant accounts still fail reconciliation",
                },
            },
        ],
    )
    assert node(new, ids["p1"]).label == "Billing" and node(new, ids["p1"]).doc_role == "sentence"
    assert node(new, ids["e1"]).basis == "quoted"
    cleared, _ = apply(new, [{"op": "edit", "id": ids["e2"], "clear_quote": True}], "board")
    assert node(cleared, ids["e2"]).quote is None and node(cleared, ids["e2"]).basis == "stated"
    by_model, _ = apply(new, [{"op": "edit", "id": ids["e2"], "clear_quote": True}], "model")
    assert node(by_model, ids["e2"]).basis == "unconfirmed"


def test_edit_quote_that_fails_keeps_the_node_and_reports_an_issue():
    g, ids = helper()
    new, result = apply(
        g, [{"op": "edit", "id": ids["e1"], "quote": {"source": ids["src"], "exact": "team of 6"}}]
    )
    assert node(new, ids["e1"]).basis == "stated" and node(new, ids["e1"]).quote is None
    assert [i.code for i in result.issues] == ["quote_not_found"]


def test_quote_on_a_point_is_not_allowed_here():
    g, ids = helper()
    fails(
        g,
        [{"op": "edit", "id": ids["p1"], "quote": {"source": ids["src"], "exact": LEDGER}}],
        "not_allowed_here",
    )


def test_role_the_kind_does_not_allow_fails():
    g, ids = helper()
    fails(g, [{"op": "edit", "id": ids["p1"], "doc_role": "closing"}], "role_not_allowed")


def test_set_style_on_a_node_replaces_its_style():
    g, ids = helper()
    new, _ = apply(g, [{"op": "set_style", "id": ids["p1"], "style": {"emphasis": "high"}}])
    assert node(new, ids["p1"]).style.emphasis == "high"
    fails(
        g,
        [{"op": "set_style", "id": ids["p1"], "style": {"sentences": {"min": 1, "max": 17}}}],
        "style_out_of_bounds",
    )
    fails(
        g,
        [{"op": "set_style", "id": ids["p1"], "style": {"sentences": {"min": 3, "max": 2}}}],
        "style_out_of_bounds",
    )


def test_set_style_without_an_id_patches_the_document_style():
    g, _ = helper()
    new, _ = apply(
        g, [{"op": "set_style", "style": {"brief": "direct, no hedging", "paragraphs_max": 4}}]
    )
    assert new.style.brief == "direct, no hedging" and new.style.paragraphs_max == 4
    assert new.style.target_words == g.style.target_words
    fails(g, [{"op": "set_style", "style": {"paragraphs_max": 10}}], "style_out_of_bounds")
    fails(
        g,
        [{"op": "set_style", "style": {"words_per_sentence": {"min": 2, "max": 20}}}],
        "style_out_of_bounds",
    )


def test_move_with_to_reparents_evidence_and_keeps_other_supports():
    g, ids = helper()
    g1, _ = apply(
        g, [{"op": "connect", "source": ids["e1"], "target": ids["main"], "relation": "supports"}]
    )
    new, _ = apply(g1, [{"op": "move", "id": ids["e1"], "to": ids["p2"]}])
    index = GraphIndex(new)
    assert index.parent(ids["e1"]) == ids["p2"]
    assert has_edge(new, ids["e1"], ids["main"], "supports")
    assert not has_edge(new, ids["e1"], ids["p1"], "supports")


def test_move_with_after_and_first_reorders_siblings():
    g, ids = helper()
    g1, r = apply(
        g,
        [{"op": "add_point", "ref": "p3", "text": "Support has no cover.", "parent": ids["main"]}],
    )
    p3 = r.created["p3"]
    order = lambda graph: [
        n.id
        for n in sorted(  # noqa: E731
            (n for n in graph.nodes if n.kind == "point"), key=lambda n: n.position
        )
    ]
    assert order(g1) == [ids["p1"], ids["p2"], p3]
    g2, _ = apply(g1, [{"op": "move", "id": p3, "first": True}])
    assert order(g2) == [p3, ids["p1"], ids["p2"]]
    g3, _ = apply(g2, [{"op": "move", "id": p3, "after": ids["p1"]}])
    assert order(g3) == [ids["p1"], p3, ids["p2"]]
    # Threads stay with the point whatever its position.
    assert node(g3, p3).thread == node(g1, p3).thread


def test_move_a_point_under_another_point_frees_its_thread():
    g, ids = helper()
    t1 = node(g, ids["p1"]).thread
    new, r = apply(
        g,
        [
            {"op": "move", "id": ids["p1"], "to": ids["p2"]},
            {"op": "add_point", "ref": "n", "text": "A new reason.", "parent": ids["main"]},
        ],
    )
    assert node(new, ids["p1"]).thread is None
    assert node(new, r.created["n"]).thread == t1


def test_connect_adds_a_second_supports_for_evidence_and_an_addresses_edge():
    b = GraphBuilder("cover_letter")
    rq = b.requirement("Spark and Airflow.")
    p = b.point("I build pipelines.")
    e = b.evidence("Moved 120 jobs to Airflow.", p)
    g = b.build()
    new, _ = apply(
        g,
        [
            {"op": "connect", "source": e, "target": b.main, "relation": "supports"},
            {"op": "connect", "source": p, "target": rq, "relation": "addresses"},
        ],
    )
    assert has_edge(new, e, b.main, "supports") and has_edge(new, p, rq, "addresses")
    assert GraphIndex(new).parent(e) == p


def test_connect_refuses_second_parent_duplicate_and_disallowed_relation():
    g, ids = helper()
    fails(
        g,
        [{"op": "connect", "source": ids["p1"], "target": ids["p2"], "relation": "supports"}],
        "second_parent",
    )
    fails(
        g,
        [{"op": "connect", "source": ids["e1"], "target": ids["p1"], "relation": "supports"}],
        "duplicate_edge",
    )
    fails(
        g,
        [{"op": "connect", "source": ids["e1"], "target": ids["ask"], "relation": "addresses"}],
        "relation_not_allowed",
    )


def test_disconnect_a_home_edge_leaves_the_node_unplaced():
    g, ids = helper()
    new, _ = apply(
        g, [{"op": "disconnect", "source": ids["e1"], "target": ids["p1"], "relation": "supports"}]
    )
    assert not GraphIndex(new).is_placed(ids["e1"])
    fails(
        g,
        [{"op": "disconnect", "source": ids["e1"], "target": ids["p2"], "relation": "supports"}],
        "unknown_edge",
    )
    fails(
        g,
        [{"op": "disconnect", "source": ids["main"], "target": ids["ask"], "relation": "leads_to"}],
        "required_node",
    )


def test_removing_the_main_point_or_the_ask_is_cannot_remove_required():
    g, ids = helper()
    fails(g, [{"op": "remove", "id": ids["main"]}], "cannot_remove_required")
    fails(g, [{"op": "remove", "id": ids["ask"], "children": "delete"}], "cannot_remove_required")


def test_removing_a_point_removes_the_gaps_it_owns():
    g, ids = helper()
    g1, r = apply(
        g,
        [{"op": "add_gap", "ref": "q", "on": ids["p1"], "label": "count", "question": "How many?"}],
    )
    new, _ = apply(g1, [{"op": "remove", "id": ids["p1"]}])
    assert r.created["q"] not in {n.id for n in new.nodes}
    assert validate_graph(new) == []


def test_removing_a_top_level_point_frees_its_thread_for_the_next():
    g, ids = helper()
    t1 = node(g, ids["p1"]).thread
    g1, _ = apply(g, [{"op": "remove", "id": ids["p1"], "children": "delete"}])
    g2, r = apply(
        g1, [{"op": "add_point", "ref": "n", "text": "A new reason.", "parent": ids["main"]}]
    )
    assert node(g2, r.created["n"]).thread == t1
    assert node(g2, ids["p2"]).thread == node(g, ids["p2"]).thread


def test_set_document_changes_title_and_reader():
    g, _ = helper()
    new, _ = apply(
        g, [{"op": "set_document", "title": "Move the Atlas cutover", "reader": "Dana Okafor"}]
    )
    assert (new.title, new.reader, new.doc_type) == (
        "Move the Atlas cutover",
        "Dana Okafor",
        "email",
    )


def test_updated_at_changes_only_on_changed_nodes():
    g, ids = helper()
    for n in g.nodes:
        n.updated_at = "2026-01-01T00:00:00+00:00"
    new, _ = apply(g, [{"op": "edit", "id": ids["p1"], "text": "Billing data is not ready."}])
    changed = {n.id for n in new.nodes if n.updated_at != "2026-01-01T00:00:00+00:00"}
    assert changed == {ids["p1"]}


def test_unknown_ids_fail_with_unknown_node():
    g, ids = helper()
    fails(g, [{"op": "add_point", "text": "x", "parent": "pt_missing"}], "unknown_node")
    fails(g, [{"op": "fill_gap", "id": ids["p1"], "text": "x"}], "not_allowed_here")
    fails(g, [{"op": "move", "id": ids["p1"], "after": ids["e1"]}], "not_a_sibling")
    fails(g, [{"op": "set_document", "title": "x" * 121}], "text_too_long")
