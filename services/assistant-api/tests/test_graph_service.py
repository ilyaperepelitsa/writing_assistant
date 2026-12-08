"""The service: the graph stored in the session, one module as the only way in (S9)."""

import asyncio
import json
import re
import threading
from collections import Counter
from concurrent.futures import ThreadPoolExecutor

import pytest
from fixtures_text import JOB_POSTING, NOTES

from assistant_api.graph import service
from assistant_api.graph.draft import draft_status
from assistant_api.graph.findings import compute_findings, point_status, requirement_status
from assistant_api.graph.models import IntRange
from assistant_api.graph.outline import build_outline, describe_roles
from assistant_api.graph.rules import GraphError
from assistant_api.graph.service import CreatePayload, EvidenceIn
from assistant_api.graph.views import SupportCount
from assistant_api.models import Annotation, RewriteSuggestion, WritingSession
from assistant_api.primitives import TextSelector
from assistant_api.storage import SessionStore


def email_payload() -> CreatePayload:
    """The 6.2 email fixture, with the 6.1 notes."""
    return CreatePayload.model_validate(
        {
            "doc_type": "email",
            "title": "Move the Atlas cutover to 28 January",
            "reader": "Dana Okafor, VP Operations",
            "sources": [{"ref": "notes", "label": "Cutover notes", "kind": "notes", "text": NOTES}],
            "main_point": "We should move the Atlas cutover from 14 January to 28 January.",
            "points": [
                {
                    "ref": "A",
                    "text": "The billing data is not ready for a 14 January cutover.",
                    "evidence": [
                        {
                            "ref": "A1",
                            "text": "In the 4 December test run, 11 of 38 merchant accounts "
                            "still failed reconciliation.",
                            "quote": {
                                "source": "notes",
                                "exact": "11 of 38 merchant accounts still fail reconciliation",
                            },
                        },
                        {
                            "ref": "A2",
                            "text": "The vendor's ledger fix ships on 9 January.",
                            "quote": {
                                "source": "notes",
                                "exact": "the ledger fix ships on 9 January",
                            },
                        },
                    ],
                },
                {
                    "ref": "B",
                    "text": "Cutting over on the original date would cost more than waiting.",
                    "evidence": [
                        {
                            "ref": "B1",
                            "text": "The last manual reconciliation took finance 6 working days.",
                            "quote": {
                                "source": "notes",
                                "exact": "Last time that took 6 working days",
                            },
                        }
                    ],
                    "gaps": [
                        {
                            "ref": "G1",
                            "label": "cost of delay",
                            "question": "What would two more weeks cost?",
                        }
                    ],
                },
                {"ref": "C", "text": "Customers will not notice the delay."},
            ],
            "ask": {"text": "Please approve the 28 January date."},
            "style": {"target_words": {"min": 80, "max": 140}},
            "greeting": "Hi Dana,",
            "sign_off": "Thanks,\nSam",
        }
    )


def cover_payload() -> CreatePayload:
    return CreatePayload.model_validate(
        {
            "doc_type": "cover_letter",
            "title": "Senior Data Engineer at Halden Energy",
            "sources": [
                {"ref": "post", "label": "Job posting", "kind": "job_posting", "text": JOB_POSTING}
            ],
            "requirements": [
                {
                    "ref": "R1",
                    "text": "Five or more years building production data pipelines.",
                    "quote": {
                        "source": "post",
                        "exact": "5+ years building production data pipelines",
                    },
                },
                {
                    "ref": "R3",
                    "text": "Experience leading a small team or mentoring engineers.",
                    "quote": {
                        "source": "post",
                        "exact": "Experience leading a small team or mentoring engineers",
                    },
                },
            ],
            "main_point": "I can make Halden's forecasting data arrive sooner.",
            "points": [
                {
                    "ref": "A",
                    "text": "I have built production pipelines for six years.",
                    "addresses": ["R1"],
                    "evidence": [{"ref": "A1", "text": "I built the ingest pipelines at Norrow."}],
                }
            ],
            "ask": {"text": "I would welcome a conversation about your forecasting team."},
        }
    )


@pytest.fixture
def store(tmp_path):
    return SessionStore(tmp_path / "sessions.json")


def create(store, payload=None, channel="model"):
    return asyncio.run(
        service.create_graph(payload or email_payload(), channel=channel, store=store)
    )


def test_session_stored_before_graphs_loads_with_no_graph(tmp_path):
    path = tmp_path / "sessions.json"
    old = {
        "id": "session_old",
        "revision_id": "rev_old",
        "title": "An old session",
        "source_markdown": "One paragraph.",
        "context": {},
        "content_plan": {"paragraphs": []},
        "annotations": [],
        "rewrite_suggestions": [],
        "created_at": "2026-11-01T00:00:00+00:00",
        "updated_at": "2026-11-01T00:00:00+00:00",
    }
    path.write_text(json.dumps({"session_old": old}), encoding="utf-8")
    session = SessionStore(path).get("session_old")
    assert session.graph is None and session.graph_draft is None
    assert session.source_markdown == "One paragraph."


def test_create_graph_stores_version_1_with_a_draft_in_step(store):
    result = create(store)
    session = store.get(result.summary.session_id)
    assert re.fullmatch(r"wg_[A-Za-z0-9_-]{22}", session.id)
    assert session.title == "Move the Atlas cutover to 28 January"

    graph = session.graph
    assert graph.version == 1 and result.summary.version == 1
    assert len(graph.nodes) == 10 and len(graph.sources) == 1
    assert Counter(e.relation for e in graph.edges) == {"supports": 6, "needs": 2, "leads_to": 1}
    assert set(result.created) == {"notes", "A", "A1", "A2", "B", "B1", "G1", "C"}
    nodes = {n.id: n for n in graph.nodes}
    assert nodes[result.created["A1"]].basis == "quoted"
    assert nodes[result.created["B1"]].quote.exact == "Last time that took 6 working days"
    assert result.issues == []

    deadline = [n for n in graph.nodes if n.kind == "gap" and n.label == "deadline"]
    assert len(deadline) == 1
    assert deadline[0].producer == "system"
    assert deadline[0].text == "By when do you need an answer?"
    ask = next(n for n in graph.nodes if n.kind == "ask")
    assert any(
        e.source == ask.id and e.target == deadline[0].id and e.relation == "needs"
        for e in graph.edges
    )
    assert graph.style.greeting == "Hi Dana," and graph.style.sign_off == "Thanks,\nSam"
    assert graph.style.target_words == IntRange(min=80, max=140)

    draft = session.graph_draft
    assert draft.graph_version == 1
    assert draft.text == session.source_markdown
    assert draft.revision_id == session.revision_id
    assert draft_status(graph, draft).overall == "in_sync"
    assert len(session.content_plan.paragraphs) == len(build_outline(graph).body())

    assert result.out_of_date == []
    assert result.summary.draft.status == "in_sync"
    assert result.summary.draft.words == 83
    assert result.summary.draft.target == IntRange(min=80, max=140)


def test_cover_letter_gets_no_deadline_gap(store):
    graph = store.get(create(store, cover_payload()).summary.session_id).graph
    assert [n for n in graph.nodes if n.kind == "gap"] == []
    assert len(graph.nodes) == 6


def test_create_graph_is_not_bound_by_the_change_set_limit(store):
    payload = email_payload()
    for point in payload.points:
        point.evidence += [
            EvidenceIn(text=f"Extra detail {word} for this point.") for word in "abcd"
        ]
    # 1 source, 3 points, 3 + 12 evidence, 1 gap, the style: 21 changes, over MAX_CHANGES (20)
    assert len(service._changes(payload, "main", "ask")) == 21
    graph = store.get(create(store, payload).summary.session_id).graph
    assert graph.version == 1 and len(graph.nodes) == 22


def test_two_changes_with_the_same_version_give_one_success_and_one_conflict(store):
    result = create(store)
    sid, c = result.summary.session_id, result.created["C"]
    path = store.path
    barrier = threading.Barrier(2)

    def change(text):
        barrier.wait()
        try:
            return service.change_graph(
                sid,
                1,
                [{"op": "edit", "id": c, "text": text}],
                channel="model",
                store=SessionStore(path),
            )
        except GraphError as exc:
            return exc

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(
            pool.map(change, ["Customers will barely notice.", "Customers will not see it."])
        )
    errors = [r for r in results if isinstance(r, GraphError)]
    done = [r for r in results if not isinstance(r, GraphError)]
    assert len(done) == 1 and len(errors) == 1
    assert (errors[0].code, errors[0].message) == ("version_conflict", "expected 1, current 2")
    assert done[0].summary.version == 2
    assert store.get(sid).graph.version == 2


def test_change_graph_leaves_the_draft_and_names_what_is_out_of_date(store):
    result = create(store)
    sid = result.summary.session_id
    before = store.get(sid)
    changed = service.change_graph(
        sid,
        1,
        [
            {
                "op": "edit",
                "id": result.created["C"],
                "text": "Customers will barely notice the delay.",
            }
        ],
        channel="model",
        store=store,
    )
    after = store.get(sid)
    assert after.graph.version == 2
    assert after.graph_draft == before.graph_draft
    assert (after.source_markdown, after.revision_id) == (
        before.source_markdown,
        before.revision_id,
    )
    assert changed.out_of_date == ["Paragraph 4 of 5"]
    assert changed.summary.draft.status == "out_of_date"
    assert changed.summary.draft.out_of_date == 1


def test_update_draft_sets_the_text_and_a_new_revision_and_clears_annotations(store):
    result = create(store)
    sid, c = result.summary.session_id, result.created["C"]
    service.change_graph(
        sid,
        1,
        [{"op": "edit", "id": c, "text": "Customers will barely notice the delay."}],
        channel="model",
        store=store,
    )

    def annotate(session: WritingSession | None) -> WritingSession:
        start = session.source_markdown.index("Customers")
        selector = TextSelector(
            revision_id=session.revision_id,
            kind="span",
            char_start=start,
            char_end=start + 9,
            exact="Customers",
        )
        session.annotations = [Annotation(selector=selector, label="clarity", message="Who?")]
        session.rewrite_suggestions = [
            RewriteSuggestion(
                replacement_markdown="Clients",
                rationale="shorter",
                confidence=0.5,
                selector=selector,
            )
        ]
        return session

    before = store.update_session(sid, annotate)
    with pytest.raises(GraphError) as conflict:
        asyncio.run(service.update_draft(sid, 1, store=store))
    assert conflict.value.code == "version_conflict"

    drafted = asyncio.run(service.update_draft(sid, 2, store=store))
    after = store.get(sid)
    assert after.graph.version == 2 and drafted.summary.version == 2
    assert after.graph_draft.graph_version == 2
    assert after.source_markdown == after.graph_draft.text == drafted.text
    assert "Customers will barely notice the delay." in after.source_markdown
    assert after.revision_id != before.revision_id
    assert after.revision_id == after.graph_draft.revision_id == drafted.update.revision_id
    assert after.annotations == [] and after.rewrite_suggestions == []
    assert len(drafted.update.changed) == 1 and len(drafted.update.kept) == 4
    assert drafted.summary.draft.status == "in_sync"
    assert draft_status(after.graph, after.graph_draft).overall == "in_sync"


def test_update_draft_with_nothing_out_of_date_keeps_the_revision(store):
    sid = create(store).summary.session_id
    before = store.get(sid)
    drafted = asyncio.run(service.update_draft(sid, 1, store=store))
    after = store.get(sid)
    assert drafted.update.changed == []
    assert (after.revision_id, after.source_markdown) == (
        before.revision_id,
        before.source_markdown,
    )


def test_load_board_agrees_with_the_graph(store):
    result = create(store)
    sid = result.summary.session_id
    a, b, c = (result.created[r] for r in "ABC")
    view = service.load_board(sid, store=store)
    session = store.get(sid)
    graph = session.graph

    assert (view.session_id, view.version) == (sid, 1)
    assert view.graph == graph
    assert (view.labels.ask, view.labels.requirements) == ("Ask", "Reader needs")
    assert {view.status[p] for p in (a, b, c)} == {"backed", "bare"}
    assert (view.status[a], view.status[b], view.status[c]) == ("backed", "backed", "bare")
    for node in graph.nodes:
        if node.kind == "point":
            assert view.status[node.id] == point_status(graph, node.id)
    assert view.support[a] == SupportCount(have=2, open=0, want_min=1, want_max=3)
    assert view.support[b] == SupportCount(have=1, open=1, want_min=1, want_max=3)
    assert view.support[c] == SupportCount(have=0, open=0, want_min=1, want_max=3)
    assert view.roles == describe_roles(graph, build_outline(graph))
    assert view.outline == build_outline(graph)
    assert view.findings == compute_findings(graph, draft=session.graph_draft)
    assert view.draft == session.graph_draft
    assert view.draft_status.overall == "in_sync"
    assert view.writers == ["plain"]

    summary = view.summary
    assert [p.id for p in summary.points] == [a, b, c]
    assert [p.thread for p in summary.points] == [1, 2, 3]
    assert [p.status for p in summary.points] == ["backed", "backed", "bare"]
    assert summary.points[1].support == view.support[b]
    assert summary.points[0].becomes == view.roles[a]
    assert summary.main_point == "We should move the Atlas cutover from 14 January to 28 January."
    assert (summary.ask.text, summary.ask.open) == ("Please approve the 28 January date.", 1)
    assert summary.requirements is None
    assert summary.findings.by_code == {"no_support": 1, "open_gap": 2}
    assert summary.mode is None


def test_load_board_labels_and_requirement_status_for_a_cover_letter(store):
    result = create(store, cover_payload(), channel="board")  # stated evidence backs point A
    view = service.load_board(result.summary.session_id, store=store)
    graph = view.graph
    r1, r3 = result.created["R1"], result.created["R3"]
    assert (view.labels.ask, view.labels.requirements) == ("Close", "Role requirements")
    assert (view.status[r1], view.status[r3]) == ("answered", "unanswered")
    assert view.status[r1] == requirement_status(graph, r1)
    counts = view.summary.requirements
    assert (counts.answered, counts.claimed, counts.unanswered) == (1, 0, 1)


def test_an_unknown_or_plain_session_is_unknown_session(store):
    plain = store.save(WritingSession(source_markdown="A web app session."))
    for sid in ("wg_" + "x" * 22, plain.id):
        with pytest.raises(GraphError) as missing:
            service.load_board(sid, store=store)
        assert missing.value.code == "unknown_session"
        assert sid not in missing.value.message
