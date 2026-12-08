"""The one way in: every read and write of a stored writing graph goes through here (S9).

Each function is one `SessionStore.update_session` or `get`. The server and any future route
import this module, never `ops`, `draft` or the store directly.
"""

from __future__ import annotations

import secrets
from collections.abc import Sequence
from itertools import count
from typing import Any, Literal, get_args

from pydantic import Field

from assistant_api.graph.compose import ComposedParagraph, Composer, build_brief
from assistant_api.graph import draft as _draft
from assistant_api.graph import history as _history
from assistant_api.graph.draft import DraftUpdate, NodeTrace, SentenceTrace, regenerate
from assistant_api.graph.evidence import Channel
from assistant_api.graph.findings import compute_findings
from assistant_api.graph.history import HistoryChannel, HistoryRead
from assistant_api.graph.models import (
    DocRole,
    DocType,
    GraphDraft,
    GraphEdge,
    MAX_NODE_TEXT,
    GraphNode,
    QuoteIn,
    SourceKind,
    WritingGraph,
    _Strict,
)
from assistant_api.graph.ops import apply_changes
from assistant_api.graph.outline import build_outline, outline_to_content_plan
from assistant_api.graph.profiles import ID_PREFIX, default_style, get_profile
from assistant_api.graph.sources import draft_with_sources
from assistant_api.graph.rules import (
    GraphError,
    assign_threads,
    check_graph,
    renumber_positions,
)
from assistant_api.graph.views import (
    BoardView,
    DraftResult,
    GraphRead,
    GraphResult,
    ComposerName,
    ReadPart,
    build_board,
    build_summary,
    out_of_date_labels,
)
from assistant_api.models import WritingSession
from assistant_api.primitives import new_id
from assistant_api.storage import SessionStore

# The create payload (3.1): a tree, turned into one change set.


class SourceIn(_Strict):
    ref: str
    label: str = Field(max_length=60)
    kind: SourceKind
    text: str


class EvidenceIn(_Strict):
    ref: str | None = None
    text: str = Field(min_length=1)
    quote: QuoteIn | None = None


class GapIn(_Strict):
    ref: str | None = None
    label: str = Field(min_length=1, max_length=40)
    question: str = Field(min_length=1)


class RequirementIn(_Strict):
    ref: str
    text: str = Field(min_length=1)
    quote: QuoteIn | None = None


class PointIn(_Strict):
    ref: str | None = None
    text: str = Field(min_length=1)
    addresses: list[str] = Field(default_factory=list)  # requirement refs
    evidence: list[EvidenceIn] = Field(default_factory=list)
    gaps: list[GapIn] = Field(default_factory=list)
    points: list[PointIn] = Field(default_factory=list)  # child points, one level
    note: str = Field(default="", max_length=400)
    doc_role: DocRole = "auto"


class AskIn(_Strict):
    text: str = Field(min_length=1, max_length=MAX_NODE_TEXT)
    details: list[EvidenceIn] = Field(default_factory=list)
    gaps: list[GapIn] = Field(default_factory=list)


class CreatePayload(_Strict):
    doc_type: DocType
    title: str = Field(max_length=120)
    reader: str = Field(default="", max_length=120)
    sources: list[SourceIn] = Field(default_factory=list)
    requirements: list[RequirementIn] = Field(default_factory=list)
    main_point: str = Field(min_length=1, max_length=MAX_NODE_TEXT)
    main_point_gaps: list[GapIn] = Field(default_factory=list)
    points: list[PointIn] = Field(default_factory=list)
    ask: AskIn
    style: dict[str, Any] | None = None  # any subset of StyleBrief
    greeting: str | None = None
    sign_off: str | None = None


_AUTO = "~"  # synthetic refs start with this; they are not returned in `created`


def writers() -> list[ComposerName]:
    """What `update_draft` can use on this server."""
    return ["plain"]


def _store(store: SessionStore | None) -> SessionStore:
    return store if store is not None else SessionStore()


def _graph_of(session: WritingSession | None) -> WritingGraph:
    if session is None or session.graph is None:
        raise GraphError("unknown_session", "There is no writing graph with that id.")
    return session.graph


def _load(store: SessionStore, session_id: str) -> WritingSession:
    try:
        session = store.get(session_id)
    except KeyError:
        session = None
    _graph_of(session)
    assert session is not None
    return session


def _conflict(expected: int, current: int) -> GraphError:
    return GraphError("version_conflict", f"expected {expected}, current {current}")


def _op_name(raw: Any) -> str:
    return str(raw.get("op") if isinstance(raw, dict) else getattr(raw, "op", ""))


def _changes(payload: CreatePayload, main_id: str, ask_id: str) -> list[dict[str, Any]]:
    """The payload tree as one flat change set, parents before children."""
    numbers = count(1)
    changes: list[dict[str, Any]] = []

    def evidence(e: EvidenceIn, owner: str) -> None:
        quote = e.quote.model_dump() if e.quote else None
        changes.append(
            {
                "op": "add_evidence",
                "ref": e.ref,
                "text": e.text,
                "supports": [owner],
                "quote": quote,
            }
        )

    def gap(g: GapIn, owner: str) -> None:
        changes.append(
            {"op": "add_gap", "ref": g.ref, "on": owner, "label": g.label, "question": g.question}
        )

    def point(p: PointIn, parent: str) -> None:
        ref = p.ref or f"{_AUTO}{next(numbers)}"
        changes.append(
            {
                "op": "add_point",
                "ref": ref,
                "text": p.text,
                "parent": parent,
                "addresses": p.addresses,
                "doc_role": p.doc_role,
                "style": {"note": p.note} if p.note else None,
            }
        )
        for e in p.evidence:
            evidence(e, ref)
        for g in p.gaps:
            gap(g, ref)
        for child in p.points:
            point(child, ref)

    for s in payload.sources:
        changes.append(
            {"op": "add_source", "ref": s.ref, "label": s.label, "kind": s.kind, "text": s.text}
        )
    for r in payload.requirements:
        quote = r.quote.model_dump() if r.quote else None
        changes.append({"op": "add_requirement", "ref": r.ref, "text": r.text, "quote": quote})
    for g in payload.main_point_gaps:
        gap(g, main_id)
    for p in payload.points:
        point(p, main_id)
    for e in payload.ask.details:
        evidence(e, ask_id)
    for g in payload.ask.gaps:
        gap(g, ask_id)
    style = dict(payload.style or {})
    if payload.greeting is not None:
        style["greeting"] = payload.greeting
    if payload.sign_off is not None:
        style["sign_off"] = payload.sign_off
    if style:
        changes.append({"op": "set_style", "style": style})
    return changes


def _add_deadline_gap(graph: WritingGraph, ask_id: str) -> None:
    """The email profile's question when the ask says nothing about timing (3.1)."""
    profile = get_profile(graph.doc_type)
    gap = GraphNode(
        id=new_id(ID_PREFIX["gap"]),
        kind="gap",
        text=profile.deadline_question,
        label=profile.deadline_label,
        producer="system",
    )
    graph.nodes.append(gap)
    graph.edges.append(GraphEdge(source=ask_id, target=gap.id, relation="needs", producer="system"))
    renumber_positions(graph)
    assign_threads(graph)
    check_graph(graph)


async def create_graph(
    payload: CreatePayload,
    channel: Channel = "model",
    *,
    store: SessionStore | None = None,
    composer: Composer | None = None,
) -> GraphResult:
    """Build, check and store a new graph as version 1, with a first draft in step with it."""
    producer = "model" if channel == "model" else "writer"
    seed = WritingGraph(
        doc_type=payload.doc_type,
        title=payload.title,
        reader=payload.reader,
        style=default_style(payload.doc_type),
    )
    main = GraphNode(
        id=new_id(ID_PREFIX["main_point"]),
        kind="main_point",
        text=payload.main_point,
        producer=producer,
    )
    ask = GraphNode(
        id=new_id(ID_PREFIX["ask"]), kind="ask", text=payload.ask.text, producer=producer
    )
    seed.nodes += [main, ask]
    seed.edges.append(
        GraphEdge(source=main.id, target=ask.id, relation="leads_to", producer=producer)
    )
    renumber_positions(seed)

    # A whole payload is one set, however long: creation is not bound by MAX_CHANGES.
    graph, result = apply_changes(
        seed,
        _changes(payload, main.id, ask.id),
        expected_version=seed.version,
        channel=channel,
        limit=None,
    )
    if get_profile(graph.doc_type).expects_deadline and not (
        payload.ask.details or payload.ask.gaps
    ):
        _add_deadline_gap(graph, ask.id)
    graph.version = 1

    draft, _ = await regenerate(graph, None, "all", composer)
    session_id = f"wg_{secrets.token_urlsafe(16)}"
    store = _store(store)

    def insert(existing: WritingSession | None) -> WritingSession:
        if existing is not None:  # 128 random bits; never expected
            raise GraphError("session_exists", "A session with that id already exists.")
        session = WritingSession(
            id=session_id,
            title=graph.title,
            revision_id=draft.revision_id,
            source_markdown=draft.text,
            content_plan=outline_to_content_plan(build_outline(graph)),
            graph=graph,
            graph_draft=draft,
        )
        _history.record(store.path.parent, session, cause="create", channel=channel)
        return session

    store.update_session(session_id, insert)
    created = {ref: i for ref, i in result.created.items() if not ref.startswith(_AUTO)}
    return GraphResult(
        summary=build_summary(session_id, graph, draft),
        created=created,
        issues=result.issues,
        out_of_date=[],
    )


def change_graph(
    session_id: str,
    expected_version: int,
    changes: Sequence[Any],
    *,
    channel: Channel,
    store: SessionStore | None = None,
) -> GraphResult:
    """Apply one change set to the stored graph. The draft is left as it is (3.4)."""
    applied: dict[str, Any] = {}
    store = _store(store)

    def mutate(session: WritingSession | None) -> WritingSession:
        graph = _graph_of(session)
        assert session is not None
        new_graph, result = apply_changes(
            graph, list(changes), expected_version=expected_version, channel=channel
        )
        session.graph = new_graph
        applied["result"] = result
        ops = [_op_name(raw) for raw in changes]
        _history.record(store.path.parent, session, cause="change", channel=channel, ops=ops)
        return session

    saved = store.update_session(session_id, mutate)
    result = applied["result"]
    return GraphResult(
        summary=build_summary(session_id, saved.graph, saved.graph_draft),
        created=result.created,
        issues=result.issues,
        out_of_date=out_of_date_labels(saved.graph, saved.graph_draft),
    )


async def update_draft(
    session_id: str,
    expected_version: int,
    scope: Literal["stale", "all"] | Sequence[str] = "stale",
    *,
    store: SessionStore | None = None,
    composer: Composer | None = None,
) -> DraftResult:
    """Rewrite the out-of-date paragraphs and store the draft as the session's text (3.4)."""
    store = _store(store)
    session = _load(store, session_id)
    graph = _graph_of(session)
    if graph.version != expected_version:
        raise _conflict(expected_version, graph.version)
    draft, update = await regenerate(graph, session.graph_draft, scope, composer)
    return _save_draft(store, session_id, session, graph, expected_version, draft, update)


async def submit_draft(
    session_id: str,
    expected_version: int,
    paragraphs: Sequence[ComposedParagraph],
    *,
    store: SessionStore | None = None,
) -> DraftResult:
    """Store the paragraphs the host wrote for the ones that need writing (3.3).

    A paragraph with any validator error is refused whole and the others are taken. When nothing is
    taken, nothing is saved: the text, the revision and the history stay as they were.
    """
    store = _store(store)
    session = _load(store, session_id)
    graph = _graph_of(session)
    if graph.version != expected_version:
        raise _conflict(expected_version, graph.version)
    draft, update = await _draft.accept_submitted(graph, session.graph_draft, paragraphs)
    if not update.changed:
        return DraftResult(
            summary=build_summary(session_id, graph, session.graph_draft),
            update=update,
            text=session.source_markdown,
        )
    return _save_draft(
        store, session_id, session, graph, expected_version, draft, update, channel="model"
    )


def _save_draft(
    store: SessionStore,
    session_id: str,
    session: WritingSession,
    graph: WritingGraph,
    expected_version: int,
    draft: GraphDraft,
    update: DraftUpdate,
    channel: _history.HistoryChannel = "server",
) -> DraftResult:
    """Store a draft made from `session`'s graph, unless the graph or the draft moved meanwhile."""

    def save(current: WritingSession | None) -> WritingSession:
        stored = _graph_of(current)
        assert current is not None
        if stored.version != graph.version:
            raise _conflict(expected_version, stored.version)
        if current.graph_draft != session.graph_draft:
            raise GraphError(
                "version_conflict", "The draft changed while it was being written. Read it again."
            )
        if draft.text != current.source_markdown:
            current.annotations = []
            current.rewrite_suggestions = []
        changed = draft != current.graph_draft
        current.revision_id = draft.revision_id
        current.source_markdown = draft.text
        current.graph_draft = draft
        current.content_plan = outline_to_content_plan(build_outline(stored))
        if changed:
            _history.record(store.path.parent, current, cause="draft", channel=channel)
        return current

    saved = store.update_session(session_id, save)
    return DraftResult(
        summary=build_summary(session_id, saved.graph, saved.graph_draft),
        update=update,
        text=draft.text,
    )


def load_board(session_id: str, *, store: SessionStore | None = None) -> BoardView:
    session = _load(_store(store), session_id)
    return build_board(session_id, _graph_of(session), session.graph_draft, writers())


def get(
    session_id: str,
    include: Sequence[ReadPart] = ("outline", "findings"),
    *,
    store: SessionStore | None = None,
) -> GraphRead:
    """The summary plus the parts `include` names (4); the graph comes without source texts."""
    unknown = [part for part in include if part not in get_args(ReadPart)]
    if unknown:
        allowed = ", ".join(get_args(ReadPart))
        raise GraphError("invalid_include", f"include takes {allowed}, not {', '.join(unknown)}.")
    session = _load(_store(store), session_id)
    graph, draft = _graph_of(session), session.graph_draft
    outline = build_outline(graph)
    read = GraphRead(summary=build_summary(session_id, graph, draft))
    if "outline" in include:
        read.outline = outline
    if "findings" in include:
        read.findings = compute_findings(graph, draft=draft)
    if "graph" in include:
        texts = [s.model_copy(update={"text": ""}) for s in graph.sources]
        read.graph = graph.model_copy(update={"sources": texts})
    if "draft" in include:
        read.draft = draft
    if "brief" in include:
        read.brief = build_brief(
            graph, outline, _draft.needs_writing(graph, draft, outline=outline)
        )
    if "draft_with_sources" in include and draft is not None:
        read.draft_with_sources = draft_with_sources(draft, graph)
    return read


def trace_sentence(
    session_id: str,
    sentence_id: str | None = None,
    *,
    text: str | None = None,
    store: SessionStore | None = None,
) -> SentenceTrace:
    """From a stored sentence (by id, or a fragment matching exactly one) to what backs it (3.6)."""
    session = _load(_store(store), session_id)
    return _draft.trace_sentence(_graph_of(session), session.graph_draft, sentence_id, text=text)


def trace_node(session_id: str, node_id: str, *, store: SessionStore | None = None) -> NodeTrace:
    """From a stored node to the sentences written from it and those that link it (3.6)."""
    session = _load(_store(store), session_id)
    return _draft.trace_node(_graph_of(session), session.graph_draft, node_id)


# Version history (8.4): read, compare, restore and name.


def history(
    session_id: str,
    compare_from: int | None = None,
    compare_to: int | None = None,
    limit: int = 30,
    *,
    store: SessionStore | None = None,
) -> HistoryRead:
    """The newest checkpoints first; with `compare_from`, the difference to `compare_to` (or now)."""
    store = _store(store)
    session = _load(store, session_id)
    return _history.read(store.path.parent, session, compare_from, compare_to, limit)


def restore(
    session_id: str,
    seq: int,
    expected_version: int,
    *,
    channel: HistoryChannel = "model",
    store: SessionStore | None = None,
) -> DraftResult:
    """Bring back checkpoint `seq`: its graph as the next version and its draft as the text."""
    store = _store(store)
    found: dict[str, Any] = {}

    def mutate(session: WritingSession | None) -> WritingSession:
        graph = _graph_of(session)
        assert session is not None
        if graph.version != expected_version:
            raise _conflict(expected_version, graph.version)
        checkpoint = _history.load(store.path.parent, session).checkpoints.get(seq)
        if checkpoint is None:
            raise _history.unknown_checkpoint(seq)
        current_text = session.graph_draft.text if session.graph_draft else None
        snapshot_text = checkpoint.draft.text if checkpoint.draft else None
        if checkpoint.graph_hash == _history.graph_hash(graph) and snapshot_text == current_text:
            raise GraphError("already_current", f"Version {seq} is the current state.")
        version = graph.version + 1
        found["old"] = session.graph_draft
        draft = _history.restored_draft(checkpoint, session.graph_draft, version)
        session.graph = checkpoint.graph.model_copy(deep=True, update={"version": version})
        if draft is not None:
            if draft.text != session.source_markdown:
                session.annotations = []
                session.rewrite_suggestions = []
            session.revision_id = draft.revision_id
            session.source_markdown = draft.text
        session.graph_draft = draft
        session.content_plan = outline_to_content_plan(build_outline(session.graph))
        _history.record(
            store.path.parent, session, cause="restore", channel=channel, restored_from=seq
        )
        return session

    saved = store.update_session(session_id, mutate)
    draft = saved.graph_draft
    update = _restore_update(saved.graph, found["old"], draft)
    return DraftResult(
        summary=build_summary(session_id, saved.graph, draft),
        update=update,
        text=saved.source_markdown,
    )


def _restore_update(
    graph: WritingGraph, old: GraphDraft | None, new: GraphDraft | None
) -> DraftUpdate:
    """What a restore did to the text, in `update_draft`'s terms: body paragraphs only."""
    if new is None:
        return DraftUpdate(
            revision_id="", changed=[], kept=[], removed=[], rejected=[], words=0, findings=[]
        )

    def body(draft: GraphDraft | None) -> dict[str, str]:
        if draft is None:
            return {}
        return {
            p.id: draft.text[p.char_start : p.char_end]
            for p in draft.paragraphs
            if p.id not in _draft.FIXED
        }

    before, after = body(old), body(new)
    return DraftUpdate(
        revision_id=new.revision_id,
        changed=[pid for pid, text in after.items() if before.get(pid) != text],
        kept=[pid for pid, text in after.items() if before.get(pid) == text],
        removed=[pid for pid in before if pid not in after],
        rejected=[],
        words=_draft.body_words(new),
        findings=compute_findings(graph, draft=new),
    )


def name_version(
    session_id: str, seq: int, label: str, *, store: SessionStore | None = None
) -> HistoryRead:
    """Name checkpoint `seq` (at most 40 characters); an empty label removes the name."""
    store = _store(store)
    label = label.strip()
    if len(label) > _history.LABEL_MAX:
        raise GraphError(
            "label_too_long", f"A version name is at most {_history.LABEL_MAX} characters."
        )

    def mutate(session: WritingSession | None) -> WritingSession:
        _graph_of(session)
        assert session is not None
        if seq not in _history.load(store.path.parent, session).checkpoints:
            raise _history.unknown_checkpoint(seq)
        _history.record_label(store.path.parent, session, seq, label)
        return session

    saved = store.update_session(session_id, mutate)
    return _history.read(store.path.parent, saved)
