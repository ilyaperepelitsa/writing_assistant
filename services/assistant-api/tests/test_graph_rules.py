import pytest
from pydantic import ValidationError

from demo_helpers import Email, Letter
from assistant_api.graph.models import GraphEdge, GraphNode, IntRange, NodeStyle, WritingGraph
from assistant_api.graph.profiles import get_profile
from assistant_api.graph.rules import GraphError, check_graph, validate_graph
from graph_helpers import GraphBuilder


def codes(graph: WritingGraph) -> set[str]:
    return {code for code, _message, _node in validate_graph(graph)}


def problems_on(graph: WritingGraph, code: str) -> set[str | None]:
    return {node for c, _message, node in validate_graph(graph) if c == code}


def small_email() -> GraphBuilder:
    b = GraphBuilder("email")
    a = b.point("The billing data is not ready.")
    b.evidence("Eleven accounts still fail reconciliation.", a)
    return b


def test_minimal_email_graph_is_valid():
    graph = small_email().build()

    assert validate_graph(graph) == []
    check_graph(graph)


def test_minimal_cover_letter_with_one_requirement_is_valid():
    b = GraphBuilder(
        "cover_letter", main="I am a strong fit for this role.", ask="I would welcome a call."
    )
    r = b.requirement("Five years building data pipelines.")
    a = b.point("I have built data pipelines for seven years.", addresses=[r])
    b.evidence("I have been a data engineer since 2019.", a)

    assert validate_graph(b.build()) == []


def test_validate_graph_returns_codes_and_never_raises():
    graph = small_email().build()
    graph.edges = [e for e in graph.edges if e.relation != "leads_to"]

    result = validate_graph(graph)

    assert "required_node" in {code for code, _m, _n in result}
    assert all(isinstance(message, str) and message for _c, message, _n in result)


def test_check_graph_raises_the_first_problem():
    b = GraphBuilder()
    for i in range(6):
        b.point(f"Reason number {i}.")

    with pytest.raises(GraphError) as info:
        check_graph(b.build())

    assert info.value.code == "too_many_threads"


def test_five_top_level_points_take_threads_one_to_five():
    b = GraphBuilder()
    ids = [b.point(f"Reason number {i}.") for i in range(5)]
    graph = b.build()

    assert [b.node(i).thread for i in ids] == [1, 2, 3, 4, 5]
    assert validate_graph(graph) == []


def test_sixth_top_level_point_is_too_many_threads():
    b = GraphBuilder()
    for i in range(6):
        b.point(f"Reason number {i}.")

    assert "too_many_threads" in codes(b.build())


def test_cycle_among_points_is_cycle():
    b = GraphBuilder()
    a = b.point("Point A.")
    c = b.point("Point C.", parent=a)
    graph = b.build()
    home = next(e for e in graph.edges if e.source == a and e.relation == "supports")
    home.target = c

    assert "cycle" in codes(graph)


def test_point_under_a_child_point_is_too_deep():
    b = GraphBuilder()
    a = b.point("Point A.")
    child = b.point("Child of A.", parent=a)
    grandchild = b.point("Child of the child.", parent=child)

    assert problems_on(b.build(), "too_deep") == {grandchild}


def test_gap_with_two_owners_is_gap_owner():
    b = GraphBuilder()
    a = b.point("Point A.")
    other = b.point("Point B.")
    gap = b.gap(a, "cost", "What does it cost?")
    b.edge(other, gap, "needs")

    assert problems_on(b.build(), "gap_owner") == {gap}


def test_gap_with_no_owner_is_gap_owner():
    b = GraphBuilder()
    a = b.point("Point A.")
    gap = b.gap(a, "cost", "What does it cost?")
    graph = b.build()
    graph.edges = [e for e in graph.edges if e.target != gap]

    assert problems_on(graph, "gap_owner") == {gap}


@pytest.mark.parametrize(
    ("where", "role", "allowed"),
    [
        ("main", "opening", True),
        ("main", "sentence", False),
        ("top", "paragraph", True),
        ("top", "sentence", True),
        ("top", "omit", True),
        ("top", "bullet", False),
        ("child", "bullet", True),
        ("child", "paragraph", True),
        ("child", "closing", False),
        ("evidence", "backing", True),
        ("evidence", "bullet", True),
        ("evidence", "paragraph", False),
        ("requirement", "backing", True),
        ("requirement", "sentence", False),
        ("ask", "closing", True),
        ("ask", "opening", False),
        ("gap", "placeholder", True),
        ("gap", "sentence", False),
    ],
)
def test_role_must_be_allowed_for_kind_and_place(where, role, allowed):
    b = GraphBuilder("cover_letter")
    top = b.point("A reason.")
    ids = {
        "main": b.main,
        "ask": b.ask,
        "top": top,
        "child": b.point("A child reason.", parent=top),
        "evidence": b.evidence("A fact.", top),
        "requirement": b.requirement("A need."),
        "gap": b.gap(top, "detail", "Which detail?"),
    }
    b.node(ids[where]).doc_role = role
    graph = b.build()

    assert (ids[where] in problems_on(graph, "role_not_allowed")) is not allowed


def test_text_over_600_characters_is_text_too_long():
    graph = small_email().build()
    graph.nodes[2].text = "x" * 601

    assert problems_on(graph, "text_too_long") == {graph.nodes[2].id}
    with pytest.raises(ValidationError):
        GraphNode(id="pt_abc", kind="point", text="x" * 601, producer="writer")


def test_style_outside_its_bounds_is_style_out_of_bounds():
    graph = small_email().build()
    assert validate_graph(graph) == []

    graph.style.words_per_sentence = IntRange(min=2, max=20)
    assert "style_out_of_bounds" in codes(graph)

    graph = small_email().build()
    graph.style.paragraphs_max = 10
    assert "style_out_of_bounds" in codes(graph)

    graph = small_email().build()
    graph.style.sentences_per_paragraph = IntRange(min=1, max=17)
    assert "style_out_of_bounds" in codes(graph)

    graph = small_email().build()
    graph.style.support_per_point = IntRange(min=0, max=7)
    assert "style_out_of_bounds" in codes(graph)

    graph = small_email().build()
    graph.nodes[2].style = NodeStyle(words_per_sentence=IntRange(min=5, max=61))
    assert problems_on(graph, "style_out_of_bounds") == {graph.nodes[2].id}

    with pytest.raises(ValidationError):
        IntRange(min=4, max=3)


def test_id_with_the_wrong_prefix_for_its_kind_is_bad_id():
    graph = small_email().build()
    evidence = next(n for n in graph.nodes if n.kind == "evidence")
    old = evidence.id
    evidence.id = "pt_" + old.split("_", 1)[1]
    for edge in graph.edges:
        if edge.source == old:
            edge.source = evidence.id

    assert problems_on(graph, "bad_id") == {evidence.id}


def test_filled_gap_keeps_its_gap_id_as_evidence():
    b = GraphBuilder()
    a = b.point("Point A.")
    gap = b.gap(a, "cost", "What does it cost?")
    graph = b.build()
    node = b.node(gap)
    node.kind = "evidence"
    node.text = "Two weeks cost 40 hours."
    node.basis = "stated"
    node.doc_role = "auto"
    edge = next(e for e in graph.edges if e.target == gap)
    edge.source, edge.target, edge.relation = gap, a, "supports"

    assert validate_graph(graph) == []


def test_duplicate_ids_unknown_nodes_and_duplicate_edges():
    graph = small_email().build()
    graph.nodes.append(graph.nodes[2].model_copy())
    assert "duplicate_id" in codes(graph)

    graph = small_email().build()
    graph.edges.append(
        GraphEdge(
            source="pt_missing", target=graph.nodes[0].id, relation="supports", producer="writer"
        )
    )
    assert "unknown_node" in codes(graph)

    graph = small_email().build()
    graph.edges.append(graph.edges[-1].model_copy(update={"id": "e_copy"}))
    assert "duplicate_edge" in codes(graph)


def test_relations_outside_table_2_3_are_relation_not_allowed():
    b = GraphBuilder("cover_letter")
    r = b.requirement("A need.")
    a = b.point("A reason.")
    ev = b.evidence("A fact.", a)
    b.edge(ev, r, "addresses")
    assert "relation_not_allowed" in codes(b.build())

    b = GraphBuilder()
    b.edge(b.point("A reason."), b.ask, "supports")
    assert "relation_not_allowed" in codes(b.build())

    b = GraphBuilder()
    ev = b.evidence("A fact.", b.main)
    b.gap(ev, "x", "Which x?")
    assert "relation_not_allowed" in codes(b.build())


def test_main_point_ask_and_leads_to_are_required_once():
    graph = small_email().build()
    graph.edges = [e for e in graph.edges if e.relation != "leads_to"]
    assert "required_node" in codes(graph)

    b = small_email()
    b._node("main_point", "A second main point.")
    assert "required_node" in codes(b.build())

    graph = small_email().build()
    graph.nodes = [n for n in graph.nodes if n.kind != "ask"]
    graph.edges = [e for e in graph.edges if e.relation != "leads_to"]
    assert "required_node" in codes(graph)


def test_point_with_two_parents_is_second_parent():
    b = GraphBuilder()
    a = b.point("Point A.")
    c = b.point("Point C.")
    b.edge(c, a, "supports")

    assert problems_on(b.build(), "second_parent") == {c}


def test_threads_only_on_top_level_points_unique_and_one_to_five():
    b = GraphBuilder()
    a = b.point("Point A.")
    child = b.point("Child.", parent=a)
    graph = b.build()
    b.node(child).thread = 2
    assert problems_on(graph, "thread_invalid") == {child}

    b = GraphBuilder()
    a, c = b.point("Point A."), b.point("Point C.")
    graph = b.build()
    b.node(c).thread = b.node(a).thread
    assert "thread_invalid" in codes(graph)

    b = GraphBuilder()
    a = b.point("Point A.")
    graph = b.build()
    b.node(a).thread = 6
    assert problems_on(graph, "thread_invalid") == {a}


def test_limits_on_nodes_and_sources():
    b = GraphBuilder()
    a = b.point("Point A.")
    for i in range(57):
        b.evidence(f"Fact {i}.", a)
    assert len(b.graph.nodes) == 60
    assert "too_many_nodes" not in codes(b.build())
    b.evidence("One fact too many.", a)
    assert "too_many_nodes" in codes(b.build())

    b = small_email()
    for i in range(9):
        b.source(f"Notes {i}", "Some notes.")
    assert "too_many_sources" in codes(b.build())

    b = small_email()
    b.source("Notes", "Some notes.")
    graph = b.build()
    graph.sources[0].text = "x" * 20_001
    assert "source_too_long" in codes(graph)


def test_model_json_round_trips():
    b = small_email()
    b.gap(b.ask, "deadline", "By when do you need an answer?")
    b.source("Notes", "Some notes.\n")
    graph = b.build()

    assert WritingGraph.model_validate(graph.model_dump()) == graph
    assert WritingGraph.model_validate_json(graph.model_dump_json()) == graph


def test_schema_version_and_extra_fields_are_checked_on_load():
    data = small_email().build().model_dump()

    with pytest.raises(ValidationError):
        WritingGraph.model_validate({**data, "schema_version": 2})
    with pytest.raises(ValidationError):
        WritingGraph.model_validate({**data, "colour": "blue"})


def test_profiles_match_table_2_7():
    email, letter = get_profile("email"), get_profile("cover_letter")

    assert (email.ask_label, email.requirements_label) == ("Ask", "Reader needs")
    assert (letter.ask_label, letter.requirements_label) == ("Close", "Role requirements")
    assert email.expects_deadline and not letter.expects_deadline
    assert (email.deadline_label, email.deadline_question) == (
        "deadline",
        "By when do you need an answer?",
    )

    def ranges(style):
        return (
            (style.target_words.min, style.target_words.max),
            style.paragraphs_max,
            (style.sentences_per_paragraph.min, style.sentences_per_paragraph.max),
            (style.words_per_sentence.min, style.words_per_sentence.max),
            (style.support_per_point.min, style.support_per_point.max),
            style.greeting,
            style.sign_off,
        )

    assert ranges(email.default_style()) == (
        (60, 160),
        6,
        (1, 4),
        (6, 24),
        (1, 3),
        "Hello,",
        "Thanks,",
    )
    assert ranges(letter.default_style()) == (
        (220, 340),
        6,
        (2, 5),
        (8, 26),
        (1, 3),
        "Dear Hiring Manager,",
        "Sincerely,",
    )
    assert email.default_style() is not email.default_style()


# The 6.2 fixtures (6.5 layer 1)


def test_email_fixture_builds_and_passes_validate_graph(tmp_path):
    from assistant_api.storage import SessionStore

    email = Email(SessionStore(tmp_path / "sessions.json"))
    assert validate_graph(email.graph) == []


def test_cover_letter_fixture_builds_and_passes_validate_graph(tmp_path):
    from assistant_api.storage import SessionStore

    letter = Letter(SessionStore(tmp_path / "sessions.json"))
    assert validate_graph(letter.graph) == []
    assert letter.graph.doc_type == "cover_letter"
    assert (
        sorted(n.kind for n in letter.graph.nodes if n.kind == "requirement") == ["requirement"] * 3
    )
