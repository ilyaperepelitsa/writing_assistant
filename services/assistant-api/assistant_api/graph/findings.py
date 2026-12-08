"""Status and findings (2.9). Computed from the graph every time, never stored."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import TYPE_CHECKING, Literal

from pydantic import BaseModel, Field

from assistant_api.graph.evidence import missing_numbers, verify_quote_ref
from assistant_api.graph.models import IntRange, WritingGraph
from assistant_api.graph.outline import WRITTEN, Outline, build_outline, count_words
from assistant_api.graph.rules import GraphIndex

if TYPE_CHECKING:
    from assistant_api.graph.draft import GraphDraft

FindingCode = Literal[
    "no_support",
    "requirement_unaddressed",
    "quote_invalid",
    "open_gap",
    "unconfirmed_evidence",
    "support_below_target",
    "support_above_target",
    "number_not_in_source",
    "unplaced",
    "over_budget",
    "too_many_paragraphs",
    "length_under",
    "length_over",
    "sentence_out_of_range",
    "link_lost",
]
Severity = Literal["problem", "open", "hint"]
PointStatus = Literal["backed", "open", "bare", "parked", "unplaced"]
RequirementStatus = Literal["answered", "claimed", "unanswered"]

SEVERITY_ORDER: dict[str, int] = {"problem": 0, "open": 1, "hint": 2}
CONFIRMED = ("quoted", "stated")


class Finding(BaseModel):
    code: FindingCode
    severity: Severity
    node_id: str | None = None
    paragraph_id: str | None = None
    sentence_id: str | None = None
    message: str
    action: str | None = None


class FindingCounts(BaseModel):
    problems: int = 0
    open: int = 0
    hints: int = 0
    by_code: dict[str, int] = Field(default_factory=dict)
    top: list[str] = Field(default_factory=list)


@dataclass(frozen=True)
class Reach:
    evidence_reachable: bool
    basis_reachable: bool


def mark_reachability(graph: WritingGraph) -> dict[str, Reach]:
    """Fixed-point propagation along `supports` (child to parent) and `needs` (gap to owner)."""
    nodes = {n.id: n for n in graph.nodes}
    evidence = {n.id: False for n in graph.nodes}
    basis = {n.id: False for n in graph.nodes}
    for node in graph.nodes:
        if node.doc_role == "omit":
            continue
        if node.kind == "evidence" and node.basis in CONFIRMED:
            evidence[node.id] = basis[node.id] = True
        elif node.kind == "evidence" or node.kind == "gap":
            basis[node.id] = True
    flows: list[tuple[str, str]] = []
    for edge in graph.edges:
        if edge.source not in nodes or edge.target not in nodes:
            continue
        if edge.relation == "supports":
            flows.append((edge.source, edge.target))
        elif edge.relation == "needs":
            flows.append((edge.target, edge.source))
    flows = [(child, parent) for child, parent in flows if nodes[child].doc_role != "omit"]
    changed = True
    while changed:
        changed = False
        for child, parent in flows:
            if evidence[child] and not evidence[parent]:
                evidence[parent] = changed = True
            if basis[child] and not basis[parent]:
                basis[parent] = changed = True
    return {i: Reach(evidence[i], basis[i]) for i in nodes}


def point_status(
    graph: WritingGraph,
    node_id: str,
    *,
    index: GraphIndex | None = None,
    reach: dict[str, Reach] | None = None,
) -> PointStatus:
    index = index or GraphIndex(graph)
    reach = reach if reach is not None else mark_reachability(graph)
    if not index.is_placed(node_id):
        return "unplaced"
    if index.nodes[node_id].doc_role == "omit":
        return "parked"
    if reach[node_id].evidence_reachable:
        return "backed"
    if reach[node_id].basis_reachable:
        return "open"
    return "bare"


def requirement_status(
    graph: WritingGraph,
    node_id: str,
    *,
    index: GraphIndex | None = None,
    reach: dict[str, Reach] | None = None,
) -> RequirementStatus:
    index = index or GraphIndex(graph)
    reach = reach if reach is not None else mark_reachability(graph)
    statuses = {
        point_status(graph, p, index=index, reach=reach)
        for p in index.addressed_by.get(node_id, [])
    }
    if "backed" in statuses:
        return "answered"
    if statuses & {"open", "bare"}:
        return "claimed"
    return "unanswered"


def support_counts(
    graph: WritingGraph, node_id: str, index: GraphIndex, reach: dict[str, Reach]
) -> tuple[int, int]:
    """(have, open) for one point, the numbers behind the support ring (5.x) and the hints.

    have: confirmed evidence, and child points with confirmed evidence below them.
    open: gaps, unconfirmed suggestions, and child points that are only open.
    Parked (omit) children count for nothing.
    """
    have = waiting = 0
    for edge in graph.edges:
        if edge.relation == "supports" and edge.target == node_id:
            child = index.nodes.get(edge.source)
            if child is None or child.doc_role == "omit":
                continue
            if reach[child.id].evidence_reachable:
                have += 1
            elif reach[child.id].basis_reachable:
                waiting += 1
        elif edge.relation == "needs" and edge.source == node_id and edge.target in index.nodes:
            waiting += 1
    return have, waiting


def support_target(graph: WritingGraph, node_id: str, index: GraphIndex) -> IntRange:
    return index.nodes[node_id].style.support or graph.style.support_per_point


def compute_findings(graph: WritingGraph, draft: GraphDraft | None = None) -> list[Finding]:
    """Every finding the graph gives, problems first, then open items, then hints.

    With the stored draft, the draft's own hints too: length, long or short sentences, and
    sentences edited outside the graph.
    """
    index = GraphIndex(graph)
    reach = mark_reachability(graph)
    sources = {s.id: s for s in graph.sources}
    out: list[Finding] = []

    def add(code: str, severity: str, node_id: str, message: str, action: str | None = None):
        out.append(
            Finding(code=code, severity=severity, node_id=node_id, message=message, action=action)
        )

    for node in graph.nodes:
        kind = node.kind
        if kind in ("point", "evidence", "gap") and not index.is_placed(node.id):
            add("unplaced", "hint", node.id, "Not connected, so not written.", "Move under…")
            continue
        if kind == "point":
            status = point_status(graph, node.id, index=index, reach=reach)
            if status == "bare":
                add("no_support", "problem", node.id, "Nothing backs this yet.", "Add support")
            elif status != "parked":
                have, waiting = support_counts(graph, node.id, index, reach)
                want = support_target(graph, node.id, index)
                if have + waiting < want.min:  # something is still owed (5.x ring rule)
                    add(
                        "support_below_target",
                        "hint",
                        node.id,
                        f"{have} of {want.min} to {want.max} pieces of support.",
                        "Add support",
                    )
                elif have > want.max:
                    add(
                        "support_above_target",
                        "hint",
                        node.id,
                        f"{have} pieces of support; the style asks for at most {want.max}.",
                    )
        elif kind == "requirement":
            if requirement_status(graph, node.id, index=index, reach=reach) == "unanswered":
                add(
                    "requirement_unaddressed",
                    "problem",
                    node.id,
                    "No point answers this yet.",
                    "Add a point",
                )
        elif kind == "gap":
            add("open_gap", "open", node.id, f"Missing: {node.label}. {node.text}")
        if kind in ("evidence", "requirement") and node.quote is not None:
            source = sources.get(node.quote.source_id)
            if source is None or verify_quote_ref(source, node.quote) is not None:
                add(
                    "quote_invalid",
                    "problem",
                    node.id,
                    "This quote no longer matches its source.",
                    "Quote from a source",
                )
            elif kind == "evidence":
                for number in missing_numbers(node.text, source.text):
                    add(
                        "number_not_in_source",
                        "hint",
                        node.id,
                        f"{number} is not in {source.label}.",
                    )
        if kind == "evidence" and node.basis == "unconfirmed":
            add(
                "unconfirmed_evidence",
                "open",
                node.id,
                "ChatGPT suggested this. Confirm it or remove it.",
                "Confirm",
            )
    outline = build_outline(graph)
    out.extend(_outline_findings(graph, outline))
    if draft is not None:
        out.extend(_draft_findings(graph, outline, draft))
    return sorted(out, key=lambda f: SEVERITY_ORDER[f.severity])


def _range_message(n: int, wanted: IntRange) -> str:
    return f"{n} words; the style asks for {wanted.min} to {wanted.max}."


def _outline_findings(graph: WritingGraph, outline: Outline) -> list[Finding]:
    out: list[Finding] = []
    body = outline.body()
    for paragraph in body:
        said = sum(1 for u in paragraph.units if u.role in WRITTEN)
        if said > paragraph.sentences.max:
            out.append(
                Finding(
                    code="over_budget",
                    severity="hint",
                    node_id=paragraph.owner_id,
                    paragraph_id=paragraph.id,
                    message=f"{said} things to say and room for "
                    f"{paragraph.sentences.max} sentences.",
                )
            )
    if len(body) > graph.style.paragraphs_max:
        out.append(
            Finding(
                code="too_many_paragraphs",
                severity="hint",
                message=f"{len(body)} paragraphs; the style asks for at most "
                f"{graph.style.paragraphs_max}.",
            )
        )
    return out


def _draft_findings(graph: WritingGraph, outline: Outline, draft: GraphDraft) -> list[Finding]:
    out: list[Finding] = []
    fixed = ("p_greeting", "p_signoff")
    body = [p for p in draft.paragraphs if p.id not in fixed]
    words = sum(count_words(draft.text[p.char_start : p.char_end]) for p in body)
    target = graph.style.target_words
    if words < target.min or words > target.max:
        out.append(
            Finding(
                code="length_under" if words < target.min else "length_over",
                severity="hint",
                message=_range_message(words, target),
            )
        )
    units = {(p.id, u.node_id): u for p in outline.paragraphs for u in p.units}
    for paragraph in body:
        for sentence in paragraph.sentences:
            if sentence.link_lost:
                out.append(
                    Finding(
                        code="link_lost",
                        severity="hint",
                        node_id=sentence.node_id,
                        paragraph_id=paragraph.id,
                        sentence_id=sentence.id,
                        message="This sentence was edited outside the graph and can no longer "
                        "be traced.",
                    )
                )
                continue
            unit = units.get((paragraph.id, sentence.node_id))
            if unit is None:
                continue
            wanted = unit.words_per_sentence
            if not wanted.min <= sentence.words <= wanted.max:
                out.append(
                    Finding(
                        code="sentence_out_of_range",
                        severity="hint",
                        node_id=sentence.node_id,
                        paragraph_id=paragraph.id,
                        sentence_id=sentence.id,
                        message=_range_message(sentence.words, wanted),
                    )
                )
    return out


def summarise(findings: list[Finding]) -> FindingCounts:
    """Counts per severity and per code, and the first three messages (for the card and model)."""
    severity = Counter(f.severity for f in findings)
    return FindingCounts(
        problems=severity["problem"],
        open=severity["open"],
        hints=severity["hint"],
        by_code=dict(Counter(f.code for f in findings)),
        top=[f.message for f in findings[:3]],
    )
