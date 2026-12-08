"""Outline to sentences (3.3): the writing brief, the plain writer and the one validator."""

from __future__ import annotations

import re
from collections import defaultdict
from collections.abc import Iterable, Sequence
from typing import Literal, Protocol

from pydantic import BaseModel, Field

from assistant_api.graph.evidence import number_tokens
from assistant_api.graph.models import DocType, IntRange, Person, WritingGraph
from assistant_api.graph.outline import (
    WRITTEN,
    Outline,
    OutlineParagraph,
    count_words,
    plain_sentence,
)

MAX_SENTENCE_WORDS = 60

RULES: list[str] = [
    "Write only what the units say. Do not add facts, numbers, names or claims.",
    "Keep every number and name exactly as given.",
    "Each [missing: ...] placeholder listed for a unit appears once, unchanged, in that unit's "
    "sentence.",
    "Every unit with role lead, sentence or bullet is written. Units with role backing may be "
    "referred to but need no sentence.",
    "Keep the units in the order given.",
    "For each piece of evidence you use, return the exact phrase of your sentence that rests on it.",
    'Do not open a paragraph with "First", "Second", "Finally" or similar. Paragraphs may be '
    "reordered without being rewritten.",
    "Stay inside the sentence and word ranges. Follow the notes.",
]

ComposeCode = Literal[
    "unknown_paragraph",
    "unknown_unit",
    "unit_missing",
    "unit_order",
    "link_not_connected",
    "phrase_not_found",
    "number_not_backed",
    "placeholder_missing",
    "placeholder_unexpected",
    "unit_not_written",
    "sentence_malformed",
    "sentence_count_out_of_range",
    "sentence_out_of_range",
    "paragraph_missing",  # asked for and not returned (regenerate, 3.5)
    "edited_by_hand",  # skipped by "stale"/"all": the writer edited it outside the graph
]

_PLACEHOLDER = re.compile(r"\[missing:\s*([^\]]*)\]")


class WritingBrief(BaseModel):
    doc_type: DocType
    title: str
    reader: str
    person: Person
    style_brief: str
    target_words: IntRange
    paragraphs: list[OutlineParagraph]  # only those requested
    neighbours: dict[str, str]  # paragraph id -> one line on the paragraphs around it
    rules: list[str]


class ComposedLink(BaseModel):
    evidence_id: str
    phrase: str  # must occur exactly once in the sentence


class ComposedSentence(BaseModel):
    node_id: str  # the unit this sentence writes
    text: str
    links: list[ComposedLink] = Field(default_factory=list)


class ComposedParagraph(BaseModel):
    id: str
    sentences: list[ComposedSentence]


class ComposeIssue(BaseModel):
    code: ComposeCode
    paragraph_id: str
    node_id: str | None = None
    message: str


class ValidationReport(BaseModel):
    accepted: list[str] = Field(default_factory=list)  # paragraph ids, in the order given
    rejected: list[str] = Field(default_factory=list)
    errors: list[ComposeIssue] = Field(default_factory=list)  # each one rejects its paragraph
    warnings: list[ComposeIssue] = Field(default_factory=list)  # never reject


class Composer(Protocol):
    name: Literal["plain", "openai", "host"]

    async def compose(self, brief: WritingBrief) -> list[ComposedParagraph]: ...


def build_brief(
    graph: WritingGraph, outline: Outline, paragraph_ids: Iterable[str] | None = None
) -> WritingBrief:
    """Everything a writer needs and nothing else: no source text beyond the quoted spans."""
    body = outline.body()
    wanted = {p.id for p in body} if paragraph_ids is None else set(paragraph_ids)
    neighbours: dict[str, str] = {}
    for i, paragraph in enumerate(body):
        if paragraph.id not in wanted:
            continue
        before = body[i - 1].units[0].text if i > 0 else "(none: this opens the document)"
        after = body[i + 1].units[0].text if i + 1 < len(body) else "(none: this ends it)"
        neighbours[paragraph.id] = f"Previous: {before} | Next: {after}"
    return WritingBrief(
        doc_type=graph.doc_type,
        title=graph.title,
        reader=graph.reader,
        person=graph.style.person,
        style_brief=graph.style.brief,
        target_words=graph.style.target_words,
        paragraphs=[p for p in body if p.id in wanted],
        neighbours=neighbours,
        rules=list(RULES),
    )


class PlainComposer:
    """No model: one sentence per written unit, the node's own words (3.3)."""

    name: Literal["plain"] = "plain"

    async def compose(self, brief: WritingBrief) -> list[ComposedParagraph]:
        out: list[ComposedParagraph] = []
        for paragraph in brief.paragraphs:
            sentences: list[ComposedSentence] = []
            for unit in paragraph.units:
                if unit.role not in WRITTEN:
                    continue
                text = plain_sentence(unit)
                links = (
                    [ComposedLink(evidence_id=unit.node_id, phrase=text[:-1].rstrip())]
                    if unit.kind == "evidence"
                    else []
                )
                sentences.append(ComposedSentence(node_id=unit.node_id, text=text, links=links))
            out.append(ComposedParagraph(id=paragraph.id, sentences=sentences))
        return out


class HandedComposer:
    """The paragraphs the host wrote itself, handed over as they are. It composes nothing: the one
    validator checks them like any other writer's (3.3)."""

    name: Literal["host"] = "host"

    def __init__(self, paragraphs: Sequence[ComposedParagraph]) -> None:
        self.paragraphs = list(paragraphs)

    async def compose(self, brief: WritingBrief) -> list[ComposedParagraph]:
        return list(self.paragraphs)


def sentence_material(paragraph: OutlineParagraph, sentence: ComposedSentence) -> list[str]:
    """What a sentence may rest on: its unit's text, the requirements the unit answers, and the
    text and quote of each piece of evidence it links (and its own quote, for evidence)."""
    units = {u.node_id: u for u in paragraph.units}
    out: list[str] = []
    unit = units.get(sentence.node_id)
    if unit is not None:
        out += [unit.text, *unit.addresses]
        if unit.kind == "evidence":
            out += unit.quotes
    for link in sentence.links:
        evidence = units.get(link.evidence_id)
        if evidence is not None and evidence.kind == "evidence":
            out += [evidence.text, *evidence.quotes]
    return out


def validate_composed(
    brief: WritingBrief, composed: Sequence[ComposedParagraph]
) -> ValidationReport:
    """One validator for every writer. A paragraph with any error is rejected as a whole."""
    requested = {p.id: p for p in brief.paragraphs}
    report = ValidationReport()
    for out in composed:
        paragraph = requested.get(out.id)
        if paragraph is None:
            errors = [
                ComposeIssue(
                    code="unknown_paragraph",
                    paragraph_id=out.id,
                    message=f"{out.id} is not one of the paragraphs asked for.",
                )
            ]
        else:
            errors, warnings = _check_paragraph(paragraph, out)
            report.warnings += warnings
        report.errors += errors
        (report.rejected if errors else report.accepted).append(out.id)
    return report


def _check_paragraph(
    paragraph: OutlineParagraph, out: ComposedParagraph
) -> tuple[list[ComposeIssue], list[ComposeIssue]]:
    pid = paragraph.id
    errors: list[ComposeIssue] = []
    warnings: list[ComposeIssue] = []

    def issue(into: list[ComposeIssue], code: str, node_id: str | None, message: str) -> None:
        into.append(ComposeIssue(code=code, paragraph_id=pid, node_id=node_id, message=message))  # type: ignore[arg-type]

    units = {u.node_id: u for u in paragraph.units}
    written = [u.node_id for u in paragraph.units if u.role in WRITTEN]
    order = {node_id: i for i, node_id in enumerate(written)}
    lead = paragraph.units[0]
    texts: dict[str, list[str]] = defaultdict(list)
    linked: set[str] = set()
    furthest = -1

    for sentence in out.sentences:
        nid, text = sentence.node_id, sentence.text
        unit = units.get(nid)
        if unit is None:
            issue(errors, "unknown_unit", nid, f"{nid} is not part of this paragraph.")
            continue
        if unit.role not in WRITTEN:
            issue(errors, "unit_not_written", nid, "Backing material gets no sentence of its own.")
            continue
        words = count_words(text)
        if not text.strip() or "\n" in text or "\r" in text or words > MAX_SENTENCE_WORDS:
            issue(
                errors,
                "sentence_malformed",
                nid,
                f"A sentence must be one line of 1 to {MAX_SENTENCE_WORDS} words.",
            )
        elif not unit.words_per_sentence.min <= words <= unit.words_per_sentence.max:
            w = unit.words_per_sentence
            issue(
                warnings,
                "sentence_out_of_range",
                nid,
                f"{words} words; the style asks for {w.min} to {w.max}.",
            )
        if order[nid] < furthest:
            issue(errors, "unit_order", nid, "The sentences are not in the order of the outline.")
        furthest = max(furthest, order[nid])
        texts[nid].append(text)
        for link in sentence.links:
            if link.evidence_id in unit.evidence_ids or link.evidence_id in lead.evidence_ids:
                linked.add(link.evidence_id)
            else:
                issue(
                    errors,
                    "link_not_connected",
                    nid,
                    f"{link.evidence_id} does not support this part of the paragraph.",
                )
            if not link.phrase or text.count(link.phrase) != 1:
                issue(
                    errors,
                    "phrase_not_found",
                    nid,
                    f'"{link.phrase}" does not occur exactly once in the sentence.',
                )
        backed = set().union(*(number_tokens(m) for m in sentence_material(paragraph, sentence)))
        for token in sorted(number_tokens(text) - backed):
            issue(
                errors,
                "number_not_backed",
                nid,
                f"{token} is not in the point, its evidence or its requirement.",
            )
        for label in _PLACEHOLDER.findall(text):
            if label not in unit.gap_labels:
                issue(
                    errors,
                    "placeholder_unexpected",
                    nid,
                    f"[missing: {label}] is not a placeholder of this unit.",
                )

    for nid in written:
        unit = units[nid]
        if nid not in texts:
            if not (unit.kind == "evidence" and nid in linked):
                issue(errors, "unit_missing", nid, f'Nothing writes "{unit.text}".')
            continue
        for label in unit.gap_labels:
            token = f"[missing: {label}]"
            if sum(t.count(token) for t in texts[nid]) != 1:
                issue(errors, "placeholder_missing", nid, f"{token} must appear exactly once.")

    count, wanted = len(out.sentences), paragraph.sentences
    if not wanted.min <= count <= wanted.max:
        issue(
            warnings,
            "sentence_count_out_of_range",
            None,
            f"{count} sentences; the style asks for {wanted.min} to {wanted.max}.",
        )
    return errors, warnings


# About 150 function words. Words in this list are never reported as added.
FUNCTION_WORDS = frozenset(
    """a about above across after again against all almost already also although always am an
    and another any anyone anything are around as at away back be because been before being
    below between both but by can cannot could did do does doing done down during each either
    else enough even ever every everyone everything few for from further get gets got had has
    have having he her here hers herself him himself his how however i if in into is it its
    itself just least less let like many may me might more most much must my myself neither
    never next no nobody none nor not nothing now of off often on once one only onto or other
    others our ours ourselves out over own per perhaps please quite rather really same shall
    she should since so some someone something still such than that the their theirs them
    themselves then there these they this those though through thus to too toward towards
    under until up upon us very via was we well were what whatever when whenever where whereas
    whether which while who whom whose why will with within without would yet you your yours
    yourself yourselves""".split()
)
_WORD = re.compile(r"[A-Za-z][A-Za-z'’-]*")


def _stem(word: str) -> str:
    word = word.lower().replace("’", "'")
    if word.endswith("'s"):
        word = word[:-2]
    for suffix in ("ing", "ed", "es", "s"):
        if word.endswith(suffix) and len(word) - len(suffix) >= 3:
            return word[: -len(suffix)]
    return word


def added_word_spans(sentence: str, material: Iterable[str]) -> list[tuple[int, int]]:
    """Content words and capitalised names in a sentence that its material does not contain.

    A heuristic for "Show words not in your graph": synonyms and odd inflections are false
    positives, so the result is never an error. Placeholders are ignored.
    """
    known = {_stem(m.group()) for text in material for m in _WORD.finditer(text)}
    masked = _PLACEHOLDER.sub(lambda m: " " * len(m.group()), sentence)
    spans: list[tuple[int, int]] = []
    for match in _WORD.finditer(masked):
        word = match.group()
        if word.lower() in FUNCTION_WORDS:
            continue
        if len(word) < 3 and not word[0].isupper():
            continue
        if _stem(word) not in known:
            spans.append((match.start(), match.end()))
    return spans
