from graph_helpers import GraphBuilder

from assistant_api.graph.models import IntRange, NodeStyle
from assistant_api.graph.outline import (
    build_outline,
    count_words,
    describe_roles,
    outline_to_content_plan,
    plain_sentence,
    resolve_role,
    resolve_style,
)
from assistant_api.graph.rules import GraphIndex
from assistant_api.models import ContentPlan

E1_TEXTS = [
    "We should move the Atlas cutover from 14 January to 28 January.",
    "The billing data is not ready for a 14 January cutover. In the 4 December test run, 11 of 38 "
    "merchant accounts still failed reconciliation. The vendor's ledger fix ships on 9 January.",
    "Cutting over on the original date would cost more than waiting [missing: cost of delay]. "
    "The last manual reconciliation took finance 6 working days.",
    "Customers will not notice the delay.",
    "Please approve the 28 January date [missing: deadline].",
]


def e1_like():
    b = GraphBuilder(
        main="We should move the Atlas cutover from 14 January to 28 January.",
        ask="Please approve the 28 January date.",
        greeting="Hi Dana,",
        sign_off="Thanks,\nSam",
    )
    a = b.point("The billing data is not ready for a 14 January cutover.")
    b.evidence(
        "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation.", a
    )
    b.evidence("The vendor's ledger fix ships on 9 January.", a)
    pb = b.point("Cutting over on the original date would cost more than waiting.")
    b.gap(pb, "cost of delay", "What would two more weeks cost?")
    b.evidence("The last manual reconciliation took finance 6 working days.", pb)
    c = b.point("Customers will not notice the delay")
    b.gap(b.ask, "deadline", "By when do you need an answer?")
    return b, a, pb, c


def written(paragraph):
    return " ".join(
        plain_sentence(u) for u in paragraph.units if u.role in ("lead", "sentence", "bullet")
    )


def test_paragraph_order_and_the_fixed_lines_outside_the_count():
    b, a, pb, c = e1_like()
    outline = build_outline(b.build())
    assert [p.id for p in outline.paragraphs] == [
        "p_greeting",
        f"p_{b.main}",
        f"p_{a}",
        f"p_{pb}",
        f"p_{c}",
        f"p_{b.ask}",
        "p_signoff",
    ]
    assert [p.role for p in outline.paragraphs] == [
        "greeting",
        "opening",
        "body",
        "body",
        "body",
        "closing",
        "sign_off",
    ]
    assert [p.becomes for p in outline.paragraphs[1:-1]] == [
        f"Paragraph {i} of 5" for i in range(1, 6)
    ]
    assert [p.thread for p in outline.paragraphs] == [None, None, 1, 2, 3, None, None]
    assert outline.paragraphs[0].units == [] and outline.paragraphs[-1].units == []


def test_plain_sentences_and_planned_words_match_e1():
    b, a, pb, c = e1_like()
    outline = build_outline(b.build())
    body = outline.paragraphs[1:-1]
    assert [written(p) for p in body] == E1_TEXTS
    assert [p.planned_words for p in body] == [12, 33, 24, 6, 8]
    assert outline.planned_words == 83
    assert sum(count_words(t) for t in E1_TEXTS) == 83
    unit_b = body[2].units[0]
    assert unit_b.gap_labels == ["cost of delay"] and len(unit_b.gap_ids) == 1


def test_count_words_counts_tokens_with_a_letter_or_digit():
    assert count_words("[missing: cost of delay].") == 4
    assert count_words("Thanks,\nSam") == 2
    assert count_words("It took 6 - 7 days.") == 5
    assert count_words("") == 0


def test_plain_sentence_adds_a_full_stop_and_places_placeholders_before_it():
    b = GraphBuilder()
    p = b.point("Is this ready?")
    b.gap(p, "owner", "Who decides?")
    b.gap(p, "date", "By when?")
    q = b.point("No closing punctuation")
    b.evidence("Fine.", p)
    b.evidence("Fine.", q)
    outline = build_outline(b.build())
    leads = {u.node_id: u for par in outline.paragraphs for u in par.units}
    assert plain_sentence(leads[p]) == "Is this ready [missing: owner] [missing: date]?"
    assert plain_sentence(leads[q]) == "No closing punctuation."


def one_of_each():
    b = GraphBuilder("cover_letter")
    r1 = b.requirement("Five years of pipelines.")
    r2 = b.requirement("Mentoring.")
    gap_main = b.gap(b.main, "why", "Why this company?")
    a = b.point("I build pipelines.", addresses=[r1])
    a1 = b.evidence("I built 3 pipelines.", a)
    a2 = b.evidence("I moved 120 jobs.", a, doc_role="bullet")
    a3 = b.evidence("I have used Spark.", a, doc_role="backing")
    a_sent = b.point("I own the routing pipeline.", a)
    a_sent_ev = b.evidence("It runs nightly.", a_sent)
    a_bul = b.point("I keep it cheap.", a, doc_role="bullet")
    a_bul_ev = b.evidence("It costs little.", a_bul)
    a_par = b.point("I also run the warehouse.", a, doc_role="paragraph")
    a_par_ev = b.evidence("It holds 4 years of data.", a_par)
    s = b.point("I like hard problems.", doc_role="sentence")
    b.evidence("I solved one.", s)
    pb = b.point("I learn fast.")
    gap_b = b.gap(pb, "example", "When did you learn fast?")
    unconfirmed = b.evidence("I led a team of 6.", pb, basis="unconfirmed", producer="model")
    o = b.point("I like cats.", doc_role="omit")
    o1 = b.evidence("I have 2 cats.", o)
    ask_ev = b.evidence("I can start in March.", b.ask)
    gap_ask = b.gap(b.ask, "salary", "What salary?")
    g = b.build()
    loose = b.point("A loose thought.")
    g = b.build()
    g.edges = [e for e in g.edges if e.source != loose]
    ids = dict(
        r1=r1, r2=r2, gap_main=gap_main, a=a, a1=a1, a2=a2, a3=a3, a_sent=a_sent,
        a_sent_ev=a_sent_ev, a_bul=a_bul, a_bul_ev=a_bul_ev, a_par=a_par, a_par_ev=a_par_ev, s=s, pb=pb,
        gap_b=gap_b, unconfirmed=unconfirmed, o=o, o1=o1, ask_ev=ask_ev, gap_ask=gap_ask,
        loose=loose,
    )  # fmt: skip
    return b, g, ids


def test_every_becomes_label_in_table_2_5():
    b, g, n = one_of_each()
    outline = build_outline(g)
    labels = describe_roles(g, outline)
    assert [p.becomes for p in outline.paragraphs if p.role not in ("greeting", "sign_off")] == [
        f"Paragraph {i} of 5" for i in range(1, 6)
    ]
    expected = {
        b.main: "Opening paragraph",
        n["gap_main"]: "Placeholder in paragraph 1",
        n["s"]: "One sentence in the opening",
        n["a"]: "Paragraph 2 of 5",
        n["a1"]: "One sentence in paragraph 2",
        n["a2"]: "Bullet in paragraph 2",
        n["a3"]: "Backs paragraph 2, not written out",
        n["a_sent"]: "One sentence in paragraph 2",
        n["a_sent_ev"]: "One sentence in paragraph 2",
        n["a_bul"]: "Bullet in paragraph 2",
        n["a_par"]: "Paragraph 3 of 5",
        n["a_par_ev"]: "One sentence in paragraph 3",
        n["pb"]: "Paragraph 4 of 5",
        n["gap_b"]: "Placeholder in paragraph 4",
        n["unconfirmed"]: "Waiting for you to confirm",
        n["o"]: "Not in this draft",
        n["o1"]: "Not in this draft",
        n["loose"]: "Not connected, so not written",
        n["r1"]: "Answered in paragraph 2",
        n["r2"]: "Not answered yet",
        b.ask: "Closing paragraph",
        n["ask_ev"]: "One sentence in paragraph 5",
        n["gap_ask"]: "Placeholder in paragraph 5",
    }
    assert {k: labels[k] for k in expected} == expected


def test_unit_roles_and_order_inside_a_paragraph():
    b, g, n = one_of_each()
    outline = build_outline(g)
    par = next(p for p in outline.paragraphs if p.owner_id == n["a"])
    assert [(u.node_id, u.role) for u in par.units] == [
        (n["a"], "lead"),
        (n["a1"], "sentence"),
        (n["a2"], "bullet"),
        (n["a3"], "backing"),
        (n["a_sent"], "sentence"),
        (n["a_sent_ev"], "sentence"),
        (n["a_bul"], "bullet"),
        (n["a_bul_ev"], "sentence"),  # the bullet point's own evidence follows it
    ]
    lead = par.units[0]
    assert lead.evidence_ids == [n["a3"]] and lead.quotes == []
    assert lead.addresses == ["Five years of pipelines."]
    assert par.units[1].evidence_ids == [n["a1"]]
    opening = outline.paragraphs[1]
    assert [u.node_id for u in opening.units][:2] == [b.main, n["s"]]
    assert opening.units[0].gap_labels == ["why"]


def test_unconfirmed_omitted_and_unplaced_nodes_are_in_no_paragraph():
    b, g, n = one_of_each()
    outline = build_outline(g)
    in_units = {u.node_id for p in outline.paragraphs for u in p.units}
    gap_ids = {i for p in outline.paragraphs for u in p.units for i in u.gap_ids}
    for key in ("unconfirmed", "o", "o1", "loose"):
        assert n[key] not in in_units | gap_ids
    assert outline.unplaced == [n["loose"]]
    assert outline.parked == [n["o"]]
    assert {n["gap_main"], n["gap_b"], n["gap_ask"]} <= gap_ids


def test_evidence_supporting_a_second_point_is_backing_material_there():
    b = GraphBuilder()
    p1 = b.point("The data is not ready.")
    p2 = b.point("The fix is late.")
    shared = b.evidence("The fix ships on 9 January.", p1, p2)
    outline = build_outline(b.build())
    par1 = next(p for p in outline.paragraphs if p.owner_id == p1)
    par2 = next(p for p in outline.paragraphs if p.owner_id == p2)
    assert [(u.node_id, u.role) for u in par1.units] == [(p1, "lead"), (shared, "sentence")]
    assert [(u.node_id, u.role) for u in par2.units] == [(p2, "lead"), (shared, "backing")]
    assert par2.units[0].evidence_ids == [shared]
    assert describe_roles(b.build(), outline)[shared] == "One sentence in paragraph 2"


def test_top_level_point_as_sentence_joins_the_opening():
    b = GraphBuilder()
    p1 = b.point("First.")
    p2 = b.point("Second.")
    p3 = b.point("Third.")
    before = build_outline(b.build())
    assert len([p for p in before.paragraphs if p.role == "body"]) == 3
    b.node(p2).doc_role = "sentence"
    after = build_outline(b.build())
    body = [p for p in after.paragraphs if p.role == "body"]
    assert [p.owner_id for p in body] == [p1, p3]
    assert [u.node_id for u in after.paragraphs[1].units] == [b.main, p2]
    assert [p.becomes for p in after.paragraphs[1:-1]] == [
        f"Paragraph {i} of 4" for i in range(1, 5)
    ]
    assert describe_roles(b.build(), after)[p2] == "One sentence in the opening"


def test_node_style_overrides_the_document_style_for_its_paragraph_only():
    b = GraphBuilder(brief="Direct.")
    p1 = b.point(
        "First.",
        style=NodeStyle(
            sentences=IntRange(min=2, max=2),
            words_per_sentence=IntRange(min=5, max=9),
            note="Lead with the number.",
            emphasis="high",
        ),
    )
    child = b.point("Child.", p1, style=NodeStyle(note="One line only."))
    p2 = b.point("Second.")
    g = b.build()
    outline = build_outline(g)
    par1 = next(p for p in outline.paragraphs if p.owner_id == p1)
    par2 = next(p for p in outline.paragraphs if p.owner_id == p2)
    opening = outline.paragraphs[1]
    assert (par1.sentences, par1.words_per_sentence) == (
        IntRange(min=2, max=2),
        IntRange(min=5, max=9),
    )
    assert par1.notes == ["Direct.", "Lead with the number."]
    doc = g.style
    for other in (par2, opening):
        assert other.sentences == doc.sentences_per_paragraph
        assert other.words_per_sentence == doc.words_per_sentence
        assert other.notes == ["Direct."]
    # the child inherits words per sentence from its parent, and its own sentence count is 1 to 1
    child_style = resolve_style(g, child)
    assert child_style.words_per_sentence == IntRange(min=5, max=9)
    assert child_style.sentences == IntRange(min=1, max=1)
    assert child_style.emphasis == "high"
    assert child_style.notes == ["Direct.", "Lead with the number.", "One line only."]
    assert child_style.support == doc.support_per_point  # support is not inherited
    # the lead gets what is left: at most 2 - 1 (the child's minimum)
    assert par1.units[0].sentences == IntRange(min=1, max=1)
    assert resolve_role(GraphIndex(g), child) == "sentence"


def test_fingerprint_ignores_order_and_labels_but_not_content():
    b = GraphBuilder()
    p1 = b.point("First.")
    p2 = b.point("Second.")
    e = b.evidence("Eleven fail.", p1)
    base = {p.id: p.fingerprint for p in build_outline(b.build()).paragraphs}

    b.node(p1).position, b.node(p2).position = b.node(p2).position, b.node(p1).position
    swapped = build_outline(b.build())
    assert [p.owner_id for p in swapped.paragraphs if p.role == "body"] == [p2, p1]
    assert {p.id: p.fingerprint for p in swapped.paragraphs} == base

    b.point("Third.")
    added = {p.id: p.fingerprint for p in build_outline(b.build()).paragraphs}
    assert all(added[k] == v for k, v in base.items())

    b.node(e).text = "Twelve fail."
    edited = {p.id: p.fingerprint for p in build_outline(b.build()).paragraphs}
    assert [k for k, v in base.items() if edited[k] != v] == [f"p_{p1}"]

    b.node(p2).style = NodeStyle(sentences=IntRange(min=2, max=3))
    styled = {p.id: p.fingerprint for p in build_outline(b.build()).paragraphs}
    assert [k for k in base if styled[k] != edited[k]] == [f"p_{p2}"]


def test_outline_to_content_plan_validates_and_clamps():
    b = GraphBuilder(
        sentences_per_paragraph=IntRange(min=14, max=16),
        words_per_sentence=IntRange(min=45, max=60),
    )
    p = b.point("The data is not ready.", style=NodeStyle(emphasis="critical"))
    b.evidence("Eleven fail.", p)
    gap = b.gap(p, "cost of delay", "What would it cost?")
    outline = build_outline(b.build())
    plan = outline_to_content_plan(outline)
    plan = ContentPlan.model_validate(plan.model_dump())
    assert [pp.paragraph_id for pp in plan.paragraphs] == [f"p_{b.main}", f"p_{p}", f"p_{b.ask}"]
    assert [pp.index for pp in plan.paragraphs] == [0, 1, 2]
    assert [pp.desired_role for pp in plan.paragraphs] == ["intro", "body", "conclusion"]
    body = plan.paragraphs[1]
    assert body.theme == "The data is not ready."
    assert body.emphasis == "critical"
    assert body.important_points == ["Eleven fail."]
    assert [(d.detail_type, d.text) for d in body.details] == [
        ("fact", "Eleven fail."),
        ("constraint", "Missing: cost of delay"),
    ]
    assert (body.sentence_count_min, body.sentence_count_max) == (12, 16)
    assert (body.words_per_sentence_min, body.words_per_sentence_max) == (40, 60)
    assert gap  # the gap id is only used for the detail above
