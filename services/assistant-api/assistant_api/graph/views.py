"""What the card, the model and the board are shown: `GraphSummary` and `BoardView` (4.4).

Builders only. Nothing here reads or writes the store; `service.py` does that.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel

from assistant_api.graph.compose import WritingBrief
from assistant_api.graph.draft import (
    DraftStatus,
    DraftUpdate,
    body_words,
    draft_status,
    paragraph_label,
)
from assistant_api.graph.findings import (
    Finding,
    FindingCounts,
    PointStatus,
    compute_findings,
    mark_reachability,
    point_status,
    requirement_status,
    summarise,
    support_counts,
    support_target,
)
from assistant_api.graph.models import (
    DocType,
    GraphDraft,
    IntRange,
    Issue,
    WritingGraph,
)
from assistant_api.graph.outline import Outline, build_outline, describe_roles
from assistant_api.graph.profiles import get_profile
from assistant_api.graph.rules import GraphIndex

Mode = Literal["board", "map", "document"]
ComposerName = Literal["plain", "openai"]


class SupportCount(BaseModel):
    have: int
    open: int
    want_min: int
    want_max: int


class ProfileLabels(BaseModel):
    ask: str
    requirements: str


class PointSummary(BaseModel):
    id: str
    text: str
    thread: int | None
    status: PointStatus
    becomes: str
    support: SupportCount


class AskSummary(BaseModel):
    text: str
    open: int  # gaps on the ask, and its details not yet confirmed


class RequirementCounts(BaseModel):
    answered: int
    claimed: int
    unanswered: int


class DraftSummary(BaseModel):
    status: Literal["none", "in_sync", "reordered", "out_of_date"]
    words: int  # body words
    target: IntRange
    out_of_date: int  # paragraphs not fresh


class GraphSummary(BaseModel):
    session_id: str
    version: int
    doc_type: DocType
    title: str
    reader: str
    main_point: str
    points: list[PointSummary]
    ask: AskSummary
    requirements: RequirementCounts | None
    findings: FindingCounts
    draft: DraftSummary
    mode: Mode | None = None  # set only by open_writing_graph (8.3)


class GraphResult(BaseModel):
    summary: GraphSummary
    created: dict[str, str]
    issues: list[Issue]
    out_of_date: list[str]  # paragraph labels, e.g. "Paragraph 2 of 4"


class DraftResult(BaseModel):
    summary: GraphSummary
    update: DraftUpdate
    text: str


ReadPart = Literal["outline", "findings", "graph", "draft", "brief", "draft_with_sources"]


class GraphRead(BaseModel):
    """What `get_writing_graph` returns: the summary plus the parts `include` names (4)."""

    summary: GraphSummary
    outline: Outline | None = None
    findings: list[Finding] | None = None
    graph: WritingGraph | None = None  # without source texts; sources listed by id and label
    draft: GraphDraft | None = None
    brief: WritingBrief | None = None  # paragraphs that need writing (3.3)
    draft_with_sources: str | None = None  # the draft with numbered sources (8.5)


class SourceUse(BaseModel):
    """How many quotes a source gives and the paragraphs that use them (8.5)."""

    quotes: int
    paragraphs: list[str]  # paragraph labels, in document order


def source_use(graph: WritingGraph, draft: GraphDraft | None) -> dict[str, SourceUse]:
    quoting = {n.id: n.quote.source_id for n in graph.nodes if n.quote is not None}
    used: dict[str, list[str]] = {s.id: [] for s in graph.sources}
    for paragraph in draft.paragraphs if draft is not None else []:
        label = paragraph_label(draft, paragraph)
        for sentence in paragraph.sentences:
            for link in sentence.links:
                labels = used.get(quoting.get(link.evidence_id, ""))
                if labels is not None and label not in labels:
                    labels.append(label)
    return {
        s.id: SourceUse(quotes=sum(1 for v in quoting.values() if v == s.id), paragraphs=used[s.id])
        for s in graph.sources
    }


class BoardView(BaseModel):
    session_id: str
    version: int
    graph: WritingGraph
    outline: Outline
    roles: dict[str, str]
    status: dict[str, str]
    support: dict[str, SupportCount]
    source_use: dict[str, SourceUse]
    findings: list[Finding]
    draft: GraphDraft | None
    draft_status: DraftStatus
    summary: GraphSummary
    writers: list[ComposerName]
    labels: ProfileLabels


class _Derived:
    """Everything recomputed from one graph and draft, computed once per read."""

    def __init__(self, graph: WritingGraph, draft: GraphDraft | None) -> None:
        self.graph = graph
        self.draft = draft
        self.index = GraphIndex(graph)
        self.reach = mark_reachability(graph)
        self.outline = build_outline(graph)
        self.roles = describe_roles(graph, self.outline)
        self.findings = compute_findings(graph, draft=draft)
        self.status = draft_status(graph, draft, outline=self.outline)

    def support(self, node_id: str) -> SupportCount:
        have, open_ = support_counts(self.graph, node_id, self.index, self.reach)
        want = support_target(self.graph, node_id, self.index)
        return SupportCount(have=have, open=open_, want_min=want.min, want_max=want.max)

    def point_status(self, node_id: str) -> PointStatus:
        return point_status(self.graph, node_id, index=self.index, reach=self.reach)

    def requirement_status(self, node_id: str) -> str:
        return requirement_status(self.graph, node_id, index=self.index, reach=self.reach)


def out_of_date_labels(graph: WritingGraph, draft: GraphDraft | None) -> list[str]:
    """The paragraphs a draft update would rewrite, add or drop, by the labels the writer sees."""
    if draft is None:
        return []
    outline = build_outline(graph)
    status = draft_status(graph, draft, outline=outline)
    labels = [p.becomes for p in outline.paragraphs if status.paragraphs[p.id] != "fresh"]
    body = [p.id for p in draft.paragraphs if p.id not in ("p_greeting", "p_signoff")]
    labels += [
        f"Paragraph {body.index(pid) + 1} of {len(body)} (removed)"
        for pid, s in status.paragraphs.items()
        if s == "removed" and pid in body
    ]
    return labels


def _summary(d: _Derived, session_id: str, mode: Mode | None) -> GraphSummary:
    graph, index = d.graph, d.index
    tops = sorted(
        (n for n in graph.nodes if n.kind == "point" and index.is_top_level(n.id)),
        key=lambda n: n.position,
    )
    points = [
        PointSummary(
            id=n.id,
            text=n.text,
            thread=n.thread,
            status=d.point_status(n.id),
            becomes=d.roles.get(n.id, ""),
            support=d.support(n.id),
        )
        for n in tops
    ]
    ask = index.nodes[index.ask_id]
    ask_open = 0
    for child in index.children(ask.id):
        node = index.nodes[child]
        if node.kind == "gap":
            ask_open += 1
        elif node.kind == "evidence" and node.basis == "unconfirmed" and node.doc_role != "omit":
            ask_open += 1
    requirements = [n.id for n in graph.nodes if n.kind == "requirement"]
    counts = None
    if requirements:
        statuses = [d.requirement_status(r) for r in requirements]
        counts = RequirementCounts(
            answered=statuses.count("answered"),
            claimed=statuses.count("claimed"),
            unanswered=statuses.count("unanswered"),
        )
    stale = sum(1 for s in d.status.paragraphs.values() if s != "fresh")
    return GraphSummary(
        session_id=session_id,
        version=graph.version,
        doc_type=graph.doc_type,
        title=graph.title,
        reader=graph.reader,
        main_point=index.nodes[index.main_id].text,
        points=points,
        ask=AskSummary(text=ask.text, open=ask_open),
        requirements=counts,
        findings=summarise(d.findings),
        draft=DraftSummary(
            status=d.status.overall,
            words=body_words(d.draft) if d.draft is not None else 0,
            target=graph.style.target_words,
            out_of_date=stale,
        ),
        mode=mode,
    )


def build_summary(
    session_id: str, graph: WritingGraph, draft: GraphDraft | None, mode: Mode | None = None
) -> GraphSummary:
    return _summary(_Derived(graph, draft), session_id, mode)


def build_board(
    session_id: str, graph: WritingGraph, draft: GraphDraft | None, writers: list[ComposerName]
) -> BoardView:
    d = _Derived(graph, draft)
    status: dict[str, str] = {}
    support: dict[str, SupportCount] = {}
    for node in graph.nodes:
        if node.kind == "point":
            status[node.id] = d.point_status(node.id)
            support[node.id] = d.support(node.id)
        elif node.kind == "requirement":
            status[node.id] = d.requirement_status(node.id)
    profile = get_profile(graph.doc_type)
    return BoardView(
        session_id=session_id,
        version=graph.version,
        graph=graph,
        outline=d.outline,
        roles=d.roles,
        status=status,
        support=support,
        source_use=source_use(graph, draft),
        findings=d.findings,
        draft=draft,
        draft_status=d.status,
        summary=_summary(d, session_id, None),
        writers=writers,
        labels=ProfileLabels(ask=profile.ask_label, requirements=profile.requirements_label),
    )
