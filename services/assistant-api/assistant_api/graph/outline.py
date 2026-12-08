"""Graph to outline (3.2): paragraphs, units, effective style, "becomes" labels, planned words."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field

from assistant_api.graph.evidence import canonical_sha256
from assistant_api.graph.models import IntRange, NodeKind, WritingGraph
from assistant_api.graph.rules import GraphIndex, assign_threads
from assistant_api.models import ClarifyingDetail, ContentPlan, ParagraphPlan
from assistant_api.primitives import Emphasis

__all__ = [
    "Outline",
    "OutlineParagraph",
    "OutlineUnit",
    "EffectiveStyle",
    "assign_threads",
    "build_outline",
    "count_words",
    "describe_roles",
    "outline_to_content_plan",
    "plain_sentence",
    "resolve_role",
    "resolve_style",
]

UnitRole = Literal["lead", "sentence", "bullet", "backing", "placeholder"]
ParagraphRole = Literal["greeting", "opening", "body", "closing", "sign_off"]
WRITTEN: tuple[str, ...] = ("lead", "sentence", "bullet")
CLOSING_PUNCTUATION = ".!?"

DEFAULT_ROLE: dict[str, str] = {
    "main_point": "opening",
    "top_point": "paragraph",
    "child_point": "sentence",
    "loose_point": "paragraph",
    "evidence": "sentence",
    "requirement": "backing",
    "ask": "closing",
    "gap": "placeholder",
}
OWNS_PARAGRAPH = ("opening", "paragraph", "closing")
ONE = IntRange(min=1, max=1)


class OutlineUnit(BaseModel):
    node_id: str
    kind: NodeKind
    role: UnitRole
    text: str
    quotes: list[str] = Field(default_factory=list)
    evidence_ids: list[str] = Field(default_factory=list)
    addresses: list[str] = Field(default_factory=list)
    gap_labels: list[str] = Field(default_factory=list)
    gap_ids: list[str] = Field(default_factory=list)  # same order as gap_labels
    sentences: IntRange
    words_per_sentence: IntRange
    note: str = ""


class OutlineParagraph(BaseModel):
    id: str
    owner_id: str | None
    role: ParagraphRole
    thread: int | None
    becomes: str
    units: list[OutlineUnit]
    sentences: IntRange
    words_per_sentence: IntRange
    notes: list[str]
    planned_words: int
    fingerprint: str
    emphasis: Emphasis = "medium"  # the owner's resolved emphasis (2.8)
    literal: str | None = None  # the greeting or sign-off text


class Outline(BaseModel):
    paragraphs: list[OutlineParagraph]
    planned_words: int
    unplaced: list[str]
    parked: list[str]

    def body(self) -> list[OutlineParagraph]:
        """Opening, thread paragraphs and closing: the paragraphs that are counted and numbered."""
        return [p for p in self.paragraphs if p.role not in ("greeting", "sign_off")]


class EffectiveStyle(BaseModel):
    role: str
    sentences: IntRange
    words_per_sentence: IntRange
    support: IntRange
    emphasis: Emphasis
    notes: list[str]


def count_words(text: str) -> int:
    """A token counts if it holds a letter or a digit (6.3), so "[missing:" counts as one."""
    return sum(1 for token in text.split() if any(c.isalnum() for c in token))


def resolve_role(index: GraphIndex, node_id: str) -> str:
    role = index.nodes[node_id].doc_role
    return DEFAULT_ROLE[index.place(node_id)] if role == "auto" else role


def resolve_style(
    graph: WritingGraph, node_id: str, *, index: GraphIndex | None = None
) -> EffectiveStyle:
    """2.8: node, then parent chain, then document; support is not inherited from a parent."""
    index = index or GraphIndex(graph)
    node = index.nodes[node_id]
    ancestors = [index.nodes[a] for a in index.chain(node_id)]
    lineage = [node, *ancestors]
    role = resolve_role(index, node_id)
    words = next(
        (n.style.words_per_sentence for n in lineage if n.style.words_per_sentence),
        graph.style.words_per_sentence,
    )
    emphasis = next((n.style.emphasis for n in lineage if n.style.emphasis), "medium")
    default_sentences = graph.style.sentences_per_paragraph if role in OWNS_PARAGRAPH else ONE
    notes = [graph.style.brief, *(n.style.note for n in reversed(lineage))]
    return EffectiveStyle(
        role=role,
        sentences=node.style.sentences or default_sentences,
        words_per_sentence=words,
        support=node.style.support or graph.style.support_per_point,
        emphasis=emphasis,
        notes=[n for n in notes if n],
    )


def plain_sentence(unit: OutlineUnit) -> str:
    """The unit's own text as one sentence, placeholders before the closing punctuation (3.3)."""
    text = unit.text.strip()
    end = ""
    if text and text[-1] in CLOSING_PUNCTUATION:
        text, end = text[:-1].rstrip(), text[-1]
    for label in unit.gap_labels:
        text = f"{text} [missing: {label}]"
    return text + (end or ".")


@dataclass
class _Draft:
    owner_id: str
    role: ParagraphRole
    units: list[OutlineUnit] = field(default_factory=list)
    split_off: list[str] = field(default_factory=list)


class _Builder:
    def __init__(self, graph: WritingGraph) -> None:
        self.graph = graph
        self.index = GraphIndex(graph)
        self.nodes = self.index.nodes
        self.styles: dict[str, EffectiveStyle] = {}
        self.backed_by: dict[str, list[str]] = {}  # target -> evidence whose home is elsewhere
        for source, targets in self.index.supports.items():
            for target in targets[1:]:
                if self.nodes[source].kind == "evidence" and target != self.index.home[source]:
                    self.backed_by.setdefault(target, []).append(source)

    def style(self, node_id: str) -> EffectiveStyle:
        if node_id not in self.styles:
            self.styles[node_id] = resolve_style(self.graph, node_id, index=self.index)
        return self.styles[node_id]

    def written_at_all(self, node_id: str) -> bool:
        node = self.nodes[node_id]
        if not self.index.is_placed(node_id) or resolve_role(self.index, node_id) == "omit":
            return False
        return not (node.kind == "evidence" and node.basis == "unconfirmed")

    def unit(self, node_id: str, role: UnitRole) -> OutlineUnit:
        node = self.nodes[node_id]
        style = self.style(node_id)
        unit = OutlineUnit(
            node_id=node_id,
            kind=node.kind,
            role=role,
            text=node.text,
            addresses=[self.nodes[r].text for r in self.index.addresses.get(node_id, [])],
            sentences=IntRange(min=0, max=0) if role == "backing" else style.sentences,
            words_per_sentence=style.words_per_sentence,
            note=node.style.note,
        )
        if node.kind == "evidence":
            self.attach(unit, node_id)
        return unit

    def attach(self, unit: OutlineUnit, evidence_id: str) -> None:
        unit.evidence_ids.append(evidence_id)
        quote = self.nodes[evidence_id].quote
        if quote is not None:
            unit.quotes.append(quote.exact)

    def collect(self, node_id: str, role: UnitRole, draft: _Draft) -> None:
        """Add a node's unit, then its children in position order (3.2 steps 2 to 4)."""
        unit = self.unit(node_id, role)
        draft.units.append(unit)
        for child_id in self.index.children(node_id):
            if not self.written_at_all(child_id):
                continue
            child = self.nodes[child_id]
            child_role = resolve_role(self.index, child_id)
            if child.kind == "gap":
                unit.gap_labels.append(child.label)
                unit.gap_ids.append(child_id)
            elif child.kind == "point" and child_role == "paragraph":
                draft.split_off.append(child_id)
            elif child.kind == "evidence" and child_role == "backing":
                draft.units.append(self.unit(child_id, "backing"))
                self.attach(unit, child_id)
            elif child.kind in ("point", "evidence"):
                self.collect(child_id, child_role, draft)  # type: ignore[arg-type]
                if child.kind == "evidence":  # a writer may fold this fact into the owner (3.3)
                    self.attach(unit, child_id)
        for evidence_id in self.backed_by.get(node_id, []):
            if self.written_at_all(evidence_id):
                draft.units.append(self.unit(evidence_id, "backing"))
                self.attach(unit, evidence_id)

    def paragraphs(self) -> list[_Draft]:
        out: list[_Draft] = []

        def emit(owner_id: str, role: ParagraphRole) -> None:
            draft = _Draft(owner_id, role)
            self.collect(owner_id, "lead", draft)
            out.append(draft)
            for split in draft.split_off:
                emit(split, "body")

        if self.index.main_id is not None:
            emit(self.index.main_id, "opening")
        if self.index.ask_id is not None:
            emit(self.index.ask_id, "closing")
        return out

    def finish(self, draft: _Draft, number: int, total: int) -> OutlineParagraph:
        style = self.style(draft.owner_id)
        lead, others = draft.units[0], [u for u in draft.units[1:] if u.role in WRITTEN]
        room = style.sentences.max - sum(u.sentences.min for u in others)
        lead.sentences = IntRange(min=1, max=max(1, room))
        top = self.index.top_point(draft.owner_id)
        return OutlineParagraph(
            id=f"p_{draft.owner_id}",
            owner_id=draft.owner_id,
            role=draft.role,
            thread=self.nodes[top].thread if top else None,
            emphasis=style.emphasis,
            becomes=f"Paragraph {number} of {total}",
            units=draft.units,
            sentences=style.sentences,
            words_per_sentence=style.words_per_sentence,
            notes=style.notes,
            planned_words=sum(
                count_words(plain_sentence(u)) for u in draft.units if u.role in WRITTEN
            ),
            fingerprint=fingerprint(draft.owner_id, self.nodes[draft.owner_id].text, draft.units,
                                    style, self.nodes, self.graph),
        )  # fmt: skip


def fingerprint(owner_id, owner_text, units, style, nodes, graph: WritingGraph) -> str:
    """3.4: owner text, units in order (text, role, quote span hash), placeholders, style, and
    the document settings every paragraph is written under (type, reader, person, brief, length).

    Paragraph position and the "of N" label are left out on purpose (D-13).
    """
    return canonical_sha256(
        {
            "document": [
                graph.doc_type,
                graph.reader,
                graph.style.person,
                graph.style.brief,
                graph.style.target_words.model_dump(),
            ],
            "owner": [owner_id, owner_text],
            "units": [
                {
                    "id": u.node_id,
                    "text": u.text,
                    "role": u.role,
                    "quotes": [
                        nodes[e].quote.span_sha256 for e in u.evidence_ids if nodes[e].quote
                    ],
                    "evidence": u.evidence_ids,
                    "addresses": u.addresses,
                    "placeholders": list(zip(u.gap_ids, u.gap_labels, strict=True)),
                    "sentences": u.sentences.model_dump(),
                    "words": u.words_per_sentence.model_dump(),
                    "note": u.note,
                }
                for u in units
            ],
            "style": style.model_dump(),
        }
    )


def _fixed_line(graph: WritingGraph, role: ParagraphRole, literal: str) -> OutlineParagraph:
    pid = "p_greeting" if role == "greeting" else "p_signoff"
    return OutlineParagraph(
        id=pid,
        owner_id=None,
        role=role,
        thread=None,
        becomes="Greeting" if role == "greeting" else "Sign-off",
        units=[],
        sentences=IntRange(min=0, max=0),
        words_per_sentence=graph.style.words_per_sentence,
        notes=[],
        planned_words=0,  # the fixed lines are not counted (6.3, "Body words")
        fingerprint=canonical_sha256({"literal": literal}),
        literal=literal,
    )


def build_outline(graph: WritingGraph) -> Outline:
    builder = _Builder(graph)
    drafts = builder.paragraphs()
    body = [builder.finish(d, i, len(drafts)) for i, d in enumerate(drafts, start=1)]
    index = builder.index
    unplaced = [
        n.id
        for n in graph.nodes
        if n.kind in ("point", "evidence", "gap") and not index.is_placed(n.id)
    ]
    parked = [
        n.id
        for n in graph.nodes
        if index.is_placed(n.id) and n.kind != "requirement" and resolve_role(index, n.id) == "omit"
    ]
    return Outline(
        paragraphs=[
            _fixed_line(graph, "greeting", graph.style.greeting),
            *body,
            _fixed_line(graph, "sign_off", graph.style.sign_off),
        ],
        planned_words=sum(p.planned_words for p in body),
        unplaced=unplaced,
        parked=parked,
    )


def describe_roles(graph: WritingGraph, outline: Outline) -> dict[str, str]:
    """The "becomes" label of every node (2.5)."""
    from assistant_api.graph.findings import mark_reachability, point_status  # findings uses us

    index = GraphIndex(graph)
    reach = mark_reachability(graph)
    body = outline.body()
    total = len(body)
    number: dict[str, int] = {}  # node -> paragraph number where it is written (or leads)
    unit_role: dict[str, str] = {}
    for i, paragraph in enumerate(body, start=1):
        for unit in paragraph.units:
            if unit.role in WRITTEN and unit.node_id not in number:
                number[unit.node_id] = i
                unit_role[unit.node_id] = unit.role
            for gap_id in unit.gap_ids:
                number.setdefault(gap_id, i)

    labels: dict[str, str] = {}
    for node in graph.nodes:
        nid, kind = node.id, node.kind
        if kind == "requirement":
            answered = [
                p
                for p in index.addressed_by.get(nid, [])
                if p in number and point_status(graph, p, index=index, reach=reach) == "backed"
            ]
            labels[nid] = f"Answered in paragraph {number[answered[0]]}" if answered else (
                "Not answered yet"
            )  # fmt: skip
        elif not index.is_placed(nid):
            labels[nid] = "Not connected, so not written"
        elif kind == "evidence" and node.basis == "unconfirmed":
            labels[nid] = "Waiting for you to confirm"
        elif kind == "main_point":
            labels[nid] = "Opening paragraph"
        elif kind == "ask":
            labels[nid] = "Closing paragraph"
        elif kind == "gap" and nid in number:
            labels[nid] = f"Placeholder in paragraph {number[nid]}"
        elif (
            kind == "evidence"
            and resolve_role(index, nid) == "backing"
            and nid in _homes(index, number)
        ):
            labels[nid] = f"Backs paragraph {number[index.home[nid]]}, not written out"
        elif nid in number:
            role, k = unit_role[nid], number[nid]
            if role == "lead":
                labels[nid] = f"Paragraph {k} of {total}"
            elif role == "bullet":
                labels[nid] = f"Bullet in paragraph {k}"
            elif index.is_top_level(nid):
                labels[nid] = "One sentence in the opening"
            else:
                labels[nid] = f"One sentence in paragraph {k}"
        else:
            labels[nid] = "Not in this draft"
    return labels


def _homes(index: GraphIndex, number: dict[str, int]) -> set[str]:
    """Placed evidence whose home node is written somewhere (so backing has a paragraph)."""
    return {nid for nid, home in index.home.items() if home in number}


def outline_to_content_plan(outline: Outline) -> ContentPlan:
    """Project onto the existing plan model (3.2) so the plan panel and routes keep working."""
    desired = {"opening": "intro", "body": "body", "closing": "conclusion"}
    plans: list[ParagraphPlan] = []
    for i, paragraph in enumerate(outline.body()):
        lead = paragraph.units[0]
        details: list[ClarifyingDetail] = []
        for unit in paragraph.units:
            if unit.kind == "evidence":
                details.append(ClarifyingDetail(detail_type="fact", text=unit.text))
        for unit in paragraph.units:
            for label in unit.gap_labels:
                details.append(ClarifyingDetail(detail_type="constraint", text=f"Missing: {label}"))
        s, w = paragraph.sentences, paragraph.words_per_sentence
        plans.append(
            ParagraphPlan(
                paragraph_id=paragraph.id,
                index=i,
                theme=lead.text,
                emphasis=paragraph.emphasis,
                important_points=[
                    u.text for u in paragraph.units[1:] if u.role in ("sentence", "bullet")
                ],
                details=details,
                sentence_count_min=_clamp(s.min, 1, 12),
                sentence_count_max=_clamp(s.max, 1, 16),
                words_per_sentence_min=_clamp(w.min, 3, 40),
                words_per_sentence_max=_clamp(w.max, 4, 60),
                desired_role=desired[paragraph.role],  # type: ignore[arg-type]
            )
        )
    return ContentPlan(paragraphs=plans)


def _clamp(value: int, low: int, high: int) -> int:
    return max(low, min(high, value))
