from fixtures_text import NOTES, RESUME
from graph_helpers import GraphBuilder

from demo_helpers import L_B1_LONG, L_C_POINT, Email, Letter, do_c2_steps, do_e2, do_e3
from assistant_api.graph.evidence import make_quote_ref
from assistant_api.graph.findings import (
    compute_findings,
    mark_reachability,
    point_status,
    requirement_status,
    summarise,
)
from assistant_api.graph.models import IntRange, NodeStyle


def codes(findings):
    return [(f.code, f.severity, f.node_id, f.message) for f in findings]


def test_point_with_confirmed_evidence_is_backed():
    b = GraphBuilder()
    p = b.point("The billing data is not ready.")
    b.evidence("Eleven of 38 accounts still fail.", p)
    g = b.build()
    assert point_status(g, p) == "backed"
    reach = mark_reachability(g)
    assert reach[p].evidence_reachable and reach[p].basis_reachable
    assert reach[b.main].evidence_reachable  # propagates up the supports chain
    assert compute_findings(g) == []


def test_point_holding_only_a_gap_is_open_not_bare():
    b = GraphBuilder()
    p = b.point("Waiting costs more.")
    gap = b.gap(p, "cost of delay", "What would two more weeks cost?")
    g = b.build()
    assert point_status(g, p) == "open"
    reach = mark_reachability(g)
    assert not reach[p].evidence_reachable and reach[p].basis_reachable
    assert codes(compute_findings(g)) == [
        ("open_gap", "open", gap, "Missing: cost of delay. What would two more weeks cost?")
    ]


def test_point_with_only_unconfirmed_evidence_is_open():
    b = GraphBuilder()
    p = b.point("Customers will not notice the delay.")
    ev = b.evidence("Customers were told in November.", p, basis="unconfirmed", producer="model")
    g = b.build()
    assert point_status(g, p) == "open"
    assert codes(compute_findings(g)) == [
        (
            "unconfirmed_evidence",
            "open",
            ev,
            "ChatGPT suggested this. Confirm it or remove it.",
        )
    ]


def test_bare_point_has_exactly_one_finding_no_support():
    b = GraphBuilder(support_per_point=IntRange(min=2, max=3))
    p = b.point("Customers will not notice the delay.")
    g = b.build()
    assert point_status(g, p) == "bare"
    findings = compute_findings(g)
    assert codes(findings) == [("no_support", "problem", p, "Nothing backs this yet.")]
    assert findings[0].action == "Add support"


def test_support_below_target():
    b = GraphBuilder()
    p = b.point("The billing data is not ready.", style=NodeStyle(support=IntRange(min=2, max=3)))
    b.evidence("Eleven of 38 accounts still fail.", p)
    g = b.build()
    assert codes(compute_findings(g)) == [
        ("support_below_target", "hint", p, "1 of 2 to 3 pieces of support.")
    ]


def test_document_support_target_applies_when_the_point_has_none():
    b = GraphBuilder(support_per_point=IntRange(min=2, max=3))
    p = b.point("The billing data is not ready.")
    b.evidence("Eleven of 38 accounts still fail.", p)
    b.evidence("Parked.", p, doc_role="omit")
    g = b.build()
    below = [f for f in compute_findings(g) if f.code == "support_below_target"]
    assert [(f.node_id, f.message) for f in below] == [(p, "1 of 2 to 3 pieces of support.")]


def test_an_open_item_fills_the_owed_slot_so_no_below_target_hint():
    # 5.x ring rule: owed = max(0, want_min - have - open); the open item is its own finding
    b = GraphBuilder(support_per_point=IntRange(min=2, max=3))
    p = b.point("The billing data is not ready.")
    b.evidence("Eleven of 38 accounts still fail.", p)
    b.gap(p, "cost of delay", "What would two more weeks cost?")
    g = b.build()
    assert [f.code for f in compute_findings(g)] == ["open_gap"]


def test_support_above_target_counts_backed_child_points_and_confirmed_evidence():
    b = GraphBuilder()  # email: 1 to 3
    p = b.point("The billing data is not ready.")
    child = b.point("Eleven accounts fail.", p)
    b.evidence("Eleven of 38 accounts still fail.", child)
    for text in ("One.", "Two.", "Three."):
        b.evidence(text, p)
    b.evidence("Parked.", p, doc_role="omit")
    b.evidence("Suggested.", p, basis="unconfirmed", producer="model")
    g = b.build()
    findings = [f for f in compute_findings(g) if f.code != "unconfirmed_evidence"]
    assert codes(findings) == [
        ("support_above_target", "hint", p, "4 pieces of support; the style asks for at most 3."),
        # lead, child, the child's evidence, One, Two, Three: S8 computes this hint (plan error 9)
        ("over_budget", "hint", p, "6 things to say and room for 4 sentences."),
    ]


def test_requirement_goes_unanswered_claimed_answered():
    b = GraphBuilder("cover_letter")
    r3 = b.requirement("Experience leading a small team or mentoring engineers.")
    g = b.build()
    assert requirement_status(g, r3) == "unanswered"
    assert codes(compute_findings(g)) == [
        ("requirement_unaddressed", "problem", r3, "No point answers this yet.")
    ]

    c = b.point(L_C_POINT, addresses=[r3])
    g = b.build()
    assert requirement_status(g, r3) == "claimed"
    assert [f.code for f in compute_findings(g)] == ["no_support"]

    b.evidence("I mentored 4 junior engineers.", c)
    g = b.build()
    assert requirement_status(g, r3) == "answered"
    assert compute_findings(g) == []


def test_requirement_addressed_only_by_a_parked_point_is_unanswered():
    b = GraphBuilder("cover_letter")
    r3 = b.requirement("Mentoring.")
    p = b.point("I mentor.", addresses=[r3], doc_role="omit")
    b.evidence("I mentored 4 junior engineers.", p)
    g = b.build()
    assert point_status(g, p) == "parked"
    assert requirement_status(g, r3) == "unanswered"


def test_parked_point_has_no_support_finding():
    b = GraphBuilder()
    p = b.point("Customers will not notice.", doc_role="omit")
    g = b.build()
    assert point_status(g, p) == "parked"
    assert compute_findings(g) == []


def test_omitted_evidence_does_not_back_a_point():
    b = GraphBuilder()
    p = b.point("The billing data is not ready.")
    b.evidence("Eleven fail.", p, doc_role="omit")
    g = b.build()
    assert point_status(g, p) == "bare"


def test_evidence_under_a_child_point_backs_the_top_point():
    b = GraphBuilder()
    p = b.point("The billing data is not ready.")
    child = b.point("Reconciliation still fails.", p)
    b.evidence("Eleven of 38 accounts still fail.", child)
    g = b.build()
    assert point_status(g, p) == "backed" and point_status(g, child) == "backed"


def test_second_supports_edge_also_backs():
    b = GraphBuilder()
    p1 = b.point("The billing data is not ready.")
    p2 = b.point("The fix lands too late.")
    b.evidence("The fix ships on 9 January.", p1, p2)
    g = b.build()
    assert point_status(g, p2) == "backed"


def test_unplaced_nodes_get_only_the_unplaced_hint():
    b = GraphBuilder()
    p = b.point("Placed.")
    b.evidence("Placed evidence.", p)
    g = b.build()
    loose_point = b.point("Loose.")
    loose_ev = b.evidence("Loose, suggested.", p, basis="unconfirmed", producer="model")
    g = b.build()
    g.edges = [e for e in g.edges if e.source not in (loose_point, loose_ev)]
    assert point_status(g, loose_point) == "unplaced"
    assert codes(compute_findings(g)) == [
        ("unplaced", "hint", loose_point, "Not connected, so not written."),
        ("unplaced", "hint", loose_ev, "Not connected, so not written."),
    ]


def test_quote_invalid_is_a_problem():
    b = GraphBuilder()
    b.source("Cutover notes", NOTES)
    src = b.graph.sources[0]
    p = b.point("The billing data is not ready.")
    ev = b.evidence(
        "Eleven of 38 accounts still fail.",
        p,
        basis="quoted",
        quote=make_quote_ref(src, "11 of 38 merchant accounts still fail reconciliation"),
    )
    g = b.build()
    assert compute_findings(g) == []
    g.sources[0].text = g.sources[0].text.replace("11 of 38", "12 of 38")
    assert codes(compute_findings(g)) == [
        ("quote_invalid", "problem", ev, "This quote no longer matches its source.")
    ]


def test_number_not_in_source():
    b = GraphBuilder()
    b.source("Cutover notes", NOTES)
    src = b.graph.sources[0]
    quote = make_quote_ref(src, "Last time that took 6 working days")
    p = b.point("Waiting costs more.")
    good = b.evidence("Last time it took 6 working days.", p, basis="quoted", quote=quote)
    g = b.build()
    assert compute_findings(g) == []
    b.node(good).text = "Last time it took 5 working days."
    assert codes(compute_findings(b.build())) == [
        ("number_not_in_source", "hint", good, "5 is not in Cutover notes.")
    ]


def test_four_is_not_found_inside_fourteen():
    b = GraphBuilder("cover_letter")
    b.source("Resume", RESUME, kind="resume")
    src = b.graph.sources[0]
    p = b.point("I build pipelines.")
    b.evidence(
        "Runtime fell from 6 hours to 50 minutes in 2014.",
        p,
        basis="quoted",
        quote=make_quote_ref(src, "runtime fell from 6 hours to 50 minutes"),
    )
    assert [f.message for f in compute_findings(b.build())] == ["2014 is not in Resume."]


def test_open_gap_on_the_ask_and_main_point():
    b = GraphBuilder()
    deadline = b.gap(b.ask, "deadline", "By when do you need an answer?")
    why = b.gap(b.main, "why", "Why now?")
    g = b.build()
    assert codes(compute_findings(g)) == [
        ("open_gap", "open", deadline, "Missing: deadline. By when do you need an answer?"),
        ("open_gap", "open", why, "Missing: why. Why now?"),
    ]


def test_findings_are_ordered_problem_open_hint():
    b = GraphBuilder(support_per_point=IntRange(min=2, max=3))
    gap = b.gap(b.ask, "deadline", "By when do you need an answer?")
    backed = b.point("Backed.")
    b.evidence("One.", backed)
    bare = b.point("Bare.")
    g = b.build()
    assert [(f.code, f.node_id) for f in compute_findings(g)] == [
        ("no_support", bare),
        ("open_gap", gap),
        ("support_below_target", backed),
    ]


def test_summarise_counts_by_severity_and_code_and_keeps_three_messages():
    b = GraphBuilder()
    b.point("Customers will not notice the delay.")
    p = b.point("Waiting costs more.")
    b.evidence("Six working days.", p)
    b.gap(p, "cost of delay", "What would two more weeks cost?")
    b.gap(b.ask, "deadline", "By when do you need an answer?")
    b.evidence("Suggested.", p, basis="unconfirmed", producer="model")
    counts = summarise(compute_findings(b.build()))
    assert (counts.problems, counts.open, counts.hints) == (1, 3, 0)
    assert counts.by_code == {"no_support": 1, "open_gap": 2, "unconfirmed_evidence": 1}
    assert counts.top == [
        "Nothing backs this yet.",
        "Missing: cost of delay. What would two more weeks cost?",
        "Missing: deadline. By when do you need an answer?",
    ]


# The 6.3 finding tables on the email fixture, code by code (6.5 layer 1)

EMAIL_E1_FINDINGS = [
    ("no_support", "problem", "C", "Nothing backs this yet."),
    ("open_gap", "open", "G1", "Missing: cost of delay. What would two more weeks cost?"),
    ("open_gap", "open", "deadline", "Missing: deadline. By when do you need an answer?"),
]


def _email_rows(email):
    names = {v: k for k, v in email.ids.items()}
    found = compute_findings(email.graph, draft=email.draft)
    counts = summarise(found)
    rows = [(f.code, f.severity, names.get(f.node_id), f.message) for f in found]
    return rows, (counts.problems, counts.open, counts.hints)


def test_email_fixture_e1_and_e3_finding_tables(tmp_path):
    from assistant_api.storage import SessionStore

    email = Email(SessionStore(tmp_path / "sessions.json"))
    assert _email_rows(email) == (EMAIL_E1_FINDINGS, (1, 2, 0))
    do_e2(email)
    do_e3(email)
    email.update(5)
    assert _email_rows(email) == ([EMAIL_E1_FINDINGS[1]], (0, 1, 0))


# The 6.4 finding tables on the cover-letter fixture (C1, C2, C3), code by code

LETTER_OPEN_GAP = ("open_gap", "open", "G1", "Missing: why Halden. Why this company?")
LETTER_C1_FINDINGS = [
    ("requirement_unaddressed", "problem", "R3", "No point answers this yet."),
    LETTER_OPEN_GAP,
    ("unconfirmed_evidence", "open", "B4", "ChatGPT suggested this. Confirm it or remove it."),
    ("length_under", "hint", None, "99 words; the style asks for 100 to 160."),
]


def _letter_rows(letter):
    names = {v: k for k, v in letter.ids.items()}
    found = compute_findings(letter.graph, draft=letter.draft)
    counts = summarise(found)
    rows = [(f.code, f.severity, names.get(f.node_id), f.message) for f in found]
    return rows, (counts.problems, counts.open, counts.hints)


def test_cover_letter_c1_c2_and_c3_finding_tables(tmp_path):
    from assistant_api.storage import SessionStore

    letter = Letter(SessionStore(tmp_path / "sessions.json"))
    assert _letter_rows(letter) == (LETTER_C1_FINDINGS, (1, 2, 1))
    do_c2_steps(letter)
    letter.update(4)
    assert _letter_rows(letter) == ([LETTER_OPEN_GAP], (0, 1, 0))
    letter.change(4, {"op": "edit", "id": letter.ids["B1"], "text": L_B1_LONG})
    letter.update(5)
    assert _letter_rows(letter) == (
        [
            LETTER_OPEN_GAP,
            ("sentence_out_of_range", "hint", "B1", "28 words; the style asks for 6 to 24."),
        ],
        (0, 1, 1),
    )


def test_cover_letter_requirement_goes_unanswered_claimed_answered(tmp_path):
    from assistant_api.storage import SessionStore

    letter = Letter(SessionStore(tmp_path / "sessions.json"))
    r3 = letter.ids["R3"]

    def status():
        return requirement_status(letter.graph, r3)

    assert status() == "unanswered"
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
    assert status() == "claimed"
    letter.change(2, {"op": "move", "id": letter.ids["B3"], "to": letter.ids["C"]})
    assert status() == "answered"
