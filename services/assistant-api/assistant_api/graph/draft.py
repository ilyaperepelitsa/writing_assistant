"""The stored draft and its map (3.4), what a graph edit does to it (3.5), and tracing (3.6).

Every function here takes the graph and the draft and returns new values; saving them into the
session is the service's job (S9).
"""

from __future__ import annotations

from collections.abc import Iterable, Sequence
from dataclasses import dataclass, field
from typing import Literal

from pydantic import BaseModel, Field

from assistant_api.anchors import locate_selector, selector_for
from assistant_api.graph.compose import (
    ComposedParagraph,
    ComposeIssue,
    Composer,
    HandedComposer,
    PlainComposer,
    added_word_spans,
    build_brief,
    sentence_material,
    validate_composed,
)
from assistant_api.graph.evidence import locator
from assistant_api.graph.findings import (
    Finding,
    compute_findings,
    mark_reachability,
    point_status,
    requirement_status,
)
from assistant_api.graph.models import (  # the stored draft lives beside the graph (S9)
    DraftLink,
    DraftParagraph,
    DraftSentence,
    GraphDraft,
    GraphNode,
    WritingGraph,
    Writer,
)
from assistant_api.graph.outline import (
    Outline,
    OutlineParagraph,
    ParagraphRole,
    build_outline,
    count_words,
    describe_roles,
)
from assistant_api.graph.rules import GraphError, GraphIndex
from assistant_api.primitives import TextSelector, new_id, now_iso

ParagraphStatus = Literal["fresh", "stale", "new", "removed"]
OverallStatus = Literal["none", "in_sync", "reordered", "out_of_date"]
FIXED: tuple[str, str] = ("p_greeting", "p_signoff")
PARAGRAPH_BREAK = "\n\n"
QUOTE_CONTEXT = 80

EDITED_BY_HAND = "You edited this paragraph by hand. Updating replaces your edit."
NOTE_FIXED = "Fixed line from Style."
NOTE_LOST = "Edited outside the graph. Update the draft to restore the link."
NOTE_BARE = "Nothing backs this yet."
NOTE_GONE = "What this sentence was written from is no longer in the graph."


class DraftStatus(BaseModel):
    overall: OverallStatus
    paragraphs: dict[str, ParagraphStatus]
    manual: list[str] = Field(default_factory=list)  # paragraphs edited by hand


class RejectedParagraph(BaseModel):
    id: str
    errors: list[ComposeIssue]


class DraftUpdate(BaseModel):
    revision_id: str
    changed: list[str]  # body paragraph ids rewritten; never p_greeting or p_signoff
    kept: list[str]
    removed: list[str]
    rejected: list[RejectedParagraph]
    words: int  # body words, the fixed lines not counted
    findings: list[Finding]


# Assembly (3.4)


@dataclass
class _Sentence:
    node_id: str | None
    exact: str
    start: int | None  # relative to the paragraph text; None when the link was lost
    links: list[tuple[str, str, int]] = field(default_factory=list)  # id, phrase, start
    placeholders: list[str] = field(default_factory=list)
    added: list[tuple[int, int]] = field(default_factory=list)
    words: int = 0
    stored: DraftSentence | None = None  # a lost sentence keeps its last selector


@dataclass
class _Block:
    id: str
    owner_id: str | None
    role: ParagraphRole
    thread: int | None
    fingerprint: str
    text: str
    sentences: list[_Sentence]
    writer: Writer
    composed_at: str


def _compose_block(
    paragraph: OutlineParagraph, composed: ComposedParagraph, writer: Writer, stamp: str
) -> _Block:
    """Sentences joined by one space; a bullet unit is a line starting with "- "."""
    units = {u.node_id: u for u in paragraph.units}
    text = ""
    sentences: list[_Sentence] = []
    after_bullet = False
    for sentence in composed.sentences:
        unit = units[sentence.node_id]
        bullet = unit.role == "bullet"
        if not text:
            sep = "- " if bullet else ""
        elif bullet:
            sep = "\n- "
        else:
            sep = "\n" if after_bullet else " "
        start = len(text) + len(sep)
        text += sep + sentence.text
        sentences.append(
            _Sentence(
                node_id=sentence.node_id,
                exact=sentence.text,
                start=start,
                links=[
                    (link.evidence_id, link.phrase, start + sentence.text.index(link.phrase))
                    for link in sentence.links
                ],
                placeholders=[
                    gap_id
                    for gap_id, label in zip(unit.gap_ids, unit.gap_labels, strict=True)
                    if f"[missing: {label}]" in sentence.text
                ],
                added=added_word_spans(sentence.text, sentence_material(paragraph, sentence)),
                words=count_words(sentence.text),
            )
        )
        after_bullet = bullet
    return _Block(
        paragraph.id,
        paragraph.owner_id,
        paragraph.role,
        paragraph.thread,
        paragraph.fingerprint,
        text,
        sentences,
        writer,
        stamp,
    )


def _fixed_block(paragraph: OutlineParagraph, stamp: str) -> _Block:
    literal = paragraph.literal or ""
    sentences = [_Sentence(None, literal, 0, words=count_words(literal))] if literal else []
    return _Block(
        paragraph.id,
        None,
        paragraph.role,
        None,
        paragraph.fingerprint,
        literal,
        sentences,
        "system",
        stamp,
    )


def _kept_block(draft: GraphDraft, paragraph: DraftParagraph) -> _Block:
    """A stored paragraph carried over byte for byte, its offsets made relative again."""
    base = paragraph.char_start
    sentences: list[_Sentence] = []
    for s in paragraph.sentences:
        if s.link_lost:
            sentences.append(_Sentence(s.node_id, s.selector.exact, None, stored=s))
            continue
        sentences.append(
            _Sentence(
                node_id=s.node_id,
                exact=s.selector.exact,
                start=s.selector.char_start - base,
                links=[(k.evidence_id, k.phrase, k.char_start - base) for k in s.links],
                placeholders=list(s.placeholders),
                added=list(s.added),
                words=s.words,
            )
        )
    return _Block(
        paragraph.id,
        paragraph.owner_id,
        paragraph.role,
        paragraph.thread,
        paragraph.fingerprint,
        draft.text[paragraph.char_start : paragraph.char_end],
        sentences,
        paragraph.writer,
        paragraph.composed_at,
    )


def _assemble(
    blocks: Sequence[_Block],
    graph_version: int,
    previous: GraphDraft | None,
    revision_id: str | None,
) -> GraphDraft:
    text = ""
    starts: list[int] = []
    for block in blocks:
        if block.text and text:
            text += PARAGRAPH_BREAK
        starts.append(len(text))  # an empty paragraph gets a zero-length span here
        text += block.text
    if revision_id is None:
        same = previous is not None and previous.text == text
        revision_id = previous.revision_id if same and previous else new_id("rev")

    paragraphs: list[DraftParagraph] = []
    for block, base in zip(blocks, starts, strict=True):
        sentences: list[DraftSentence] = []
        for n, s in enumerate(block.sentences, start=1):
            sid = f"{block.id}.s{n}"
            if s.start is None and s.stored is not None:
                sentences.append(s.stored.model_copy(update={"id": sid}))
                continue
            start = base + (s.start or 0)
            end = start + len(s.exact)
            selector = selector_for(text, revision_id, start, end, "sentence").model_copy(
                update={"paragraph_id": block.id, "sentence_id": sid}
            )
            links = [
                DraftLink(
                    evidence_id=e, phrase=p, char_start=base + at, char_end=base + at + len(p)
                )
                for e, p, at in s.links
            ]
            sentences.append(
                DraftSentence(
                    id=sid,
                    node_id=s.node_id,
                    selector=selector,
                    links=links,
                    placeholders=s.placeholders,
                    added=s.added,
                    words=s.words,
                )
            )
        paragraphs.append(
            DraftParagraph(
                id=block.id,
                owner_id=block.owner_id,
                role=block.role,
                thread=block.thread,
                fingerprint=block.fingerprint,
                char_start=base,
                char_end=base + len(block.text),
                sentences=sentences,
                writer=block.writer,
                composed_at=block.composed_at,
            )
        )
    draft = GraphDraft(
        graph_version=graph_version, revision_id=revision_id, text=text, paragraphs=paragraphs
    )
    _self_check(draft)
    return draft


def _self_check(draft: GraphDraft) -> None:
    """3.4 step 5. A mismatch is a bug in assembly, never bad input."""
    for p in draft.paragraphs:
        for s in p.sentences:
            if s.link_lost:
                continue
            sel = s.selector
            if draft.text[sel.char_start : sel.char_end] != sel.exact or not (
                p.char_start <= sel.char_start <= sel.char_end <= p.char_end
            ):
                raise RuntimeError(f"draft map is wrong at {s.id}")
            for link in s.links:
                if draft.text[link.char_start : link.char_end] != link.phrase:
                    raise RuntimeError(f"draft link map is wrong at {s.id}")


def assemble(
    outline: Outline,
    composed: Sequence[ComposedParagraph],
    *,
    previous: GraphDraft | None = None,
    kept: Iterable[str] = (),
    revision_id: str | None = None,
    graph_version: int,
    writer: Writer = "plain",
) -> GraphDraft:
    """The draft in outline order: composed paragraphs written, kept ones copied from `previous`.

    The greeting and sign-off are their literals; an unchanged one is carried over as stored.
    Any other outline paragraph that is neither composed nor kept is left out.
    """
    stamp = now_iso()
    written = {c.id: c for c in composed}
    stored = {p.id: p for p in previous.paragraphs} if previous else {}
    keep = set(kept)
    blocks: list[_Block] = []
    for paragraph in outline.paragraphs:
        old = stored.get(paragraph.id)
        if paragraph.literal is not None:
            if previous and old and old.fingerprint == paragraph.fingerprint:
                blocks.append(_kept_block(previous, old))
            else:
                blocks.append(_fixed_block(paragraph, stamp))
        elif paragraph.id in written:
            blocks.append(_compose_block(paragraph, written[paragraph.id], writer, stamp))
        elif previous and old and paragraph.id in keep:
            blocks.append(_kept_block(previous, old))
    return _assemble(blocks, graph_version, previous, revision_id)


# Status and the update (3.5)


def draft_status(
    graph: WritingGraph, draft: GraphDraft | None, *, outline: Outline | None = None
) -> DraftStatus:
    outline = outline or build_outline(graph)
    wanted = [(p.id, p.fingerprint) for p in outline.paragraphs]
    if draft is None:
        return DraftStatus(overall="none", paragraphs={pid: "new" for pid, _ in wanted})
    stored = {p.id: p.fingerprint for p in draft.paragraphs}
    paragraphs: dict[str, ParagraphStatus] = {}
    for pid, fp in wanted:
        if pid not in stored:
            paragraphs[pid] = "new"
        else:
            paragraphs[pid] = "fresh" if stored[pid] == fp else "stale"
    for pid in stored:
        paragraphs.setdefault(pid, "removed")
    if all(v == "fresh" for v in paragraphs.values()):
        same_order = [p.id for p in draft.paragraphs] == [pid for pid, _ in wanted]
        overall: OverallStatus = "in_sync" if same_order else "reordered"
    else:
        overall = "out_of_date"
    manual = [p.id for p in draft.paragraphs if p.writer == "manual"]
    return DraftStatus(overall=overall, paragraphs=paragraphs, manual=manual)


def needs_writing(
    graph: WritingGraph, draft: GraphDraft | None, *, outline: Outline | None = None
) -> list[str]:
    """Body paragraphs the host writer is given (3.3): out of date, or still in plain wording."""
    outline = outline or build_outline(graph)
    status = draft_status(graph, draft, outline=outline)
    plain = {p.id for p in draft.paragraphs if p.writer == "plain"} if draft else set()
    return [p.id for p in outline.body() if status.paragraphs[p.id] != "fresh" or p.id in plain]


def body_words(draft: GraphDraft) -> int:
    """Words in the opening, thread and closing paragraphs; the fixed lines are not counted."""
    return sum(
        count_words(draft.text[p.char_start : p.char_end])
        for p in draft.paragraphs
        if p.id not in FIXED
    )


async def regenerate(
    graph: WritingGraph,
    draft: GraphDraft | None,
    scope: Literal["stale", "all"] | Sequence[str] = "stale",
    composer: Composer | None = None,
) -> tuple[GraphDraft, DraftUpdate]:
    """Rewrite the chosen body paragraphs, keep the rest byte for byte, reassemble. No saving."""
    composer = composer or PlainComposer()
    outline = build_outline(graph)
    status = draft_status(graph, draft, outline=outline)
    body = [p.id for p in outline.body()]
    stored = {p.id: p for p in draft.paragraphs} if draft else {}
    rejected: dict[str, list[ComposeIssue]] = {}

    if isinstance(scope, str):
        if scope not in ("stale", "all"):
            raise GraphError("invalid_change", f'scope is "stale", "all" or a list of ids: {scope}')
        chosen = [pid for pid in body if scope == "all" or status.paragraphs[pid] != "fresh"]
        for pid in body:
            if pid in stored and stored[pid].writer == "manual":
                issue = ComposeIssue(
                    code="edited_by_hand",
                    paragraph_id=pid,
                    node_id=stored[pid].owner_id,
                    message=EDITED_BY_HAND,
                )
                rejected[pid] = [issue]
        chosen = [pid for pid in chosen if pid not in rejected]
    else:
        unknown = [pid for pid in scope if pid not in body]
        if unknown:
            raise GraphError(
                "unknown_paragraph", f"{', '.join(unknown)} is not a paragraph that can be written."
            )
        chosen = [pid for pid in body if pid in set(scope)]

    accepted: dict[str, ComposedParagraph] = {}
    if chosen:
        brief = build_brief(graph, outline, chosen)
        composed = await composer.compose(brief)
        report = validate_composed(brief, composed)
        for issue in report.errors:
            rejected.setdefault(issue.paragraph_id, []).append(issue)
        for paragraph in composed:
            if (
                paragraph.id in chosen
                and paragraph.id in report.accepted
                and paragraph.id not in report.rejected
            ):
                accepted.setdefault(paragraph.id, paragraph)
        returned = {c.id for c in composed}
        for pid in chosen:
            if pid not in returned:
                rejected[pid] = [
                    ComposeIssue(
                        code="paragraph_missing",
                        paragraph_id=pid,
                        message="The writer did not return this paragraph.",
                    )
                ]

    new = assemble(
        outline,
        list(accepted.values()),
        previous=draft,
        kept=[pid for pid in stored if pid not in accepted],
        graph_version=graph.version,
        writer=composer.name,
    )
    old_text = (
        {p.id: draft.text[p.char_start : p.char_end] for p in draft.paragraphs} if draft else {}
    )
    new_text = {p.id: new.text[p.char_start : p.char_end] for p in new.paragraphs}
    new.previous = {
        pid: old_text[pid] for pid in accepted if pid in old_text and old_text[pid] != new_text[pid]
    }
    outline_ids = {p.id for p in outline.paragraphs}
    order = {pid: i for i, pid in enumerate(body)}
    update = DraftUpdate(
        revision_id=new.revision_id,
        changed=[pid for pid in body if pid in accepted],
        kept=[pid for pid in body if pid in stored and pid not in accepted and pid not in rejected],
        removed=[pid for pid in stored if pid not in outline_ids and pid not in FIXED],
        rejected=[
            RejectedParagraph(id=pid, errors=errors)
            for pid, errors in sorted(rejected.items(), key=lambda kv: order.get(kv[0], len(order)))
        ],
        words=body_words(new),
        findings=compute_findings(graph, draft=new),
    )
    return new, update


async def accept_submitted(
    graph: WritingGraph, draft: GraphDraft | None, submitted: Sequence[ComposedParagraph]
) -> tuple[GraphDraft, DraftUpdate]:
    """Take the paragraphs the host wrote (3.3). Only a paragraph that needs writing is taken: out
    of date, or still in plain wording. Each is checked by the one validator and a paragraph with
    any error is refused whole, while the others in the same call are taken. A paragraph the
    writer edited by hand is refused too. Taken paragraphs are stored with writer `host`; nothing
    is saved here."""
    ids = [p.id for p in submitted]
    twice = sorted({pid for pid in ids if ids.count(pid) > 1})
    if twice:
        raise GraphError("invalid_change", f"{', '.join(twice)} is sent more than once.")
    outline = build_outline(graph)
    body = [p.id for p in outline.body()]
    wanted = set(needs_writing(graph, draft, outline=outline))
    stored = {p.id: p for p in draft.paragraphs} if draft else {}
    refused: dict[str, list[ComposeIssue]] = {}
    allowed: list[ComposedParagraph] = []
    for paragraph in submitted:
        pid = paragraph.id
        reason = None
        if pid not in body:
            code, reason = "unknown_paragraph", f"{pid} is not a paragraph that can be written."
        elif pid not in wanted:
            code = "unknown_paragraph"
            reason = f"{pid} is up to date and already written, so it is not asked for."
        elif pid in stored and stored[pid].writer == "manual":
            code, reason = "edited_by_hand", EDITED_BY_HAND
        if reason is None:
            allowed.append(paragraph)
            continue
        owner = stored[pid].owner_id if pid in stored else None
        refused[pid] = [ComposeIssue(code=code, paragraph_id=pid, node_id=owner, message=reason)]  # type: ignore[arg-type]

    new, update = await regenerate(graph, draft, [p.id for p in allowed], HandedComposer(allowed))
    order = {pid: i for i, pid in enumerate(body)}
    update.kept = [pid for pid in update.kept if pid not in refused]
    update.rejected = sorted(
        [*update.rejected, *(RejectedParagraph(id=pid, errors=e) for pid, e in refused.items())],
        key=lambda r: order.get(r.id, len(order)),
    )
    return new, update


# Text changed outside the graph (3.5)


def edited_by_hand(draft: GraphDraft | None, text: str) -> bool:
    return draft is not None and text != draft.text


def _blocks(text: str) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    start = 0
    while True:
        at = text.find(PARAGRAPH_BREAK, start)
        if at < 0:
            out.append((start, len(text)))
            return out
        out.append((start, at))
        start = at + len(PARAGRAPH_BREAK)


def _new_spans(draft: GraphDraft, text: str) -> list[tuple[int, int]]:
    """Map each stored paragraph to a span of the new text.

    Paragraphs whose text is unchanged anchor to an equal block, greedily and in order. Between
    two anchors, k stored paragraphs and m blocks: one to one when k == m; blocks with no
    paragraph join the anchor before them (or after, at the start); paragraphs with no block get
    an empty span there; otherwise the first paragraph takes all the blocks and the rest are
    empty. A paragraph that was already empty stays empty, after the paragraph before it.
    """
    olds = draft.paragraphs
    old_texts = [draft.text[p.char_start : p.char_end] for p in olds]
    blocks = _blocks(text)
    block_texts = [text[a:b] for a, b in blocks]
    anchor: dict[int, int] = {}
    j = 0
    for i, old in enumerate(old_texts):
        if not old:
            continue
        for k in range(j, len(blocks)):
            if block_texts[k] == old:
                anchor[i] = k
                j = k + 1
                break

    spans: dict[int, tuple[int, int]] = {i: blocks[k] for i, k in anchor.items()}
    anchored = sorted(anchor)
    bounds = [(-1, -1), *((i, anchor[i]) for i in anchored), (len(olds), len(blocks))]
    for (i0, k0), (i1, k1) in zip(bounds, bounds[1:], strict=False):
        paras = [i for i in range(i0 + 1, i1) if old_texts[i]]
        run = list(range(k0 + 1, k1))
        if len(paras) == len(run):
            spans.update({i: blocks[k] for i, k in zip(paras, run, strict=True)})
        elif not paras:
            if i0 >= 0:
                spans[i0] = (spans[i0][0], blocks[run[-1]][1])
            elif i1 < len(olds):
                spans[i1] = (blocks[run[0]][0], spans[i1][1])
        elif not run:
            at = blocks[k0][1] if k0 >= 0 else (blocks[k1][0] if k1 < len(blocks) else 0)
            spans.update({i: (at, at) for i in paras})
        else:
            first, last = blocks[run[0]][0], blocks[run[-1]][1]
            spans[paras[0]] = (first, last)
            spans.update({i: (last, last) for i in paras[1:]})
    out: list[tuple[int, int]] = []
    for i in range(len(olds)):
        if i not in spans:
            at = out[-1][1] if out else 0
            spans[i] = (at, at)
        out.append(spans[i])
    return out


def reconcile(draft: GraphDraft, text: str, revision_id: str) -> GraphDraft:
    """Re-find every sentence after the text was changed outside the graph (the web app's PUT)."""
    if text == draft.text:
        return draft
    paragraphs: list[DraftParagraph] = []
    for p, (start, end) in zip(draft.paragraphs, _new_spans(draft, text), strict=True):
        changed = text[start:end] != draft.text[p.char_start : p.char_end]
        sentences: list[DraftSentence] = []
        for s in p.sentences:
            found = None if s.link_lost else _refind(text, s.selector, start, end)
            if found is None:
                sentences.append(
                    s
                    if s.link_lost
                    else s.model_copy(update={"link_lost": True, "links": [], "added": []})
                )
                continue
            shift = found - s.selector.char_start
            selector = selector_for(
                text, revision_id, found, found + len(s.selector.exact), "sentence"
            ).model_copy(update={"paragraph_id": p.id, "sentence_id": s.id})
            links = [
                k.model_copy(
                    update={"char_start": k.char_start + shift, "char_end": k.char_end + shift}
                )
                for k in s.links
            ]
            sentences.append(s.model_copy(update={"selector": selector, "links": links}))
        paragraphs.append(
            p.model_copy(
                update={
                    "char_start": start,
                    "char_end": end,
                    "sentences": sentences,
                    "writer": "manual" if changed else p.writer,
                }
            )
        )
    new = draft.model_copy(
        update={"text": text, "revision_id": revision_id, "paragraphs": paragraphs}
    )
    _self_check(new)
    return new


def _refind(text: str, selector: TextSelector, start: int, end: int) -> int | None:
    """The sentence's new start, if it is still inside its paragraph's span."""
    match = locate_selector(text, selector)
    if match is not None and start <= match.start and match.end <= end:
        return match.start
    inside = text[start:end]
    at = inside.find(selector.exact)
    if selector.exact and at >= 0 and inside.find(selector.exact, at + 1) < 0:
        return start + at
    return None


# Tracing (3.6)


class TraceQuote(BaseModel):
    source_label: str
    locator: str  # "chars:73-125"
    exact: str
    before: str  # up to 80 characters of the source on each side
    after: str


class TraceEvidence(BaseModel):
    id: str
    text: str
    basis: str
    phrase: str | None = None  # the words of the sentence it backs, when linked
    note: str | None = None  # "You said this" for stated evidence
    quote: TraceQuote | None = None


class TraceRequirement(BaseModel):
    """A line of the job posting the sentence's point answers, with its own quote (6.4)."""

    id: str
    text: str
    quote: TraceQuote | None = None


class TraceNode(BaseModel):
    id: str
    kind: str
    text: str
    becomes: str
    status: str  # point status for points, main point and ask; the basis for evidence
    thread: int | None


class SentenceTrace(BaseModel):
    sentence_id: str
    sentence: str
    paragraph: str  # "Paragraph 2 of 4", "Greeting", "Sign-off"
    node: TraceNode | None
    evidence: list[TraceEvidence]
    requirements: list[TraceRequirement]  # the reader needs the node addresses
    gaps: list[str]  # the questions of the open placeholders in the sentence
    added_words: list[str]
    writer: str
    note: str | None = None


class TracedSentence(BaseModel):
    id: str
    paragraph_id: str
    text: str
    phrase: str | None = None


class NodeTrace(BaseModel):
    node_id: str
    written: list[TracedSentence]  # sentences written from the node
    linked: list[TracedSentence]  # sentences that link the node as evidence


def _sentence_text(draft: GraphDraft, s: DraftSentence) -> str:
    if s.link_lost:
        return s.selector.exact
    return draft.text[s.selector.char_start : s.selector.char_end]


def _find_sentence(
    draft: GraphDraft | None, sentence_id: str | None, text: str | None
) -> tuple[DraftParagraph, DraftSentence]:
    pairs = [(p, s) for p in draft.paragraphs for s in p.sentences] if draft else []
    if sentence_id is not None:
        for p, s in pairs:
            if s.id == sentence_id:
                return p, s
        raise GraphError("sentence_not_found", f"There is no sentence {sentence_id}.")
    if not text:
        raise GraphError("sentence_not_found", "Give a sentence id or a fragment of its text.")
    hits = [(p, s) for p, s in pairs if not s.link_lost and text in _sentence_text(draft, s)]  # type: ignore[arg-type]
    if not hits:
        raise GraphError("sentence_not_found", f'No sentence contains "{text}".')
    if len(hits) > 1:
        named = "; ".join(f'{s.id}: "{_sentence_text(draft, s)}"' for _, s in hits)  # type: ignore[arg-type]
        raise GraphError(
            "sentence_ambiguous",
            f'"{text}" is in more than one sentence ({named}). Quote more of it.',
        )
    return hits[0]


def paragraph_label(draft: GraphDraft, paragraph: DraftParagraph) -> str:
    if paragraph.id == "p_greeting":
        return "Greeting"
    if paragraph.id == "p_signoff":
        return "Sign-off"
    body = [p.id for p in draft.paragraphs if p.id not in FIXED]
    return f"Paragraph {body.index(paragraph.id) + 1} of {len(body)}"


def trace_sentence(
    graph: WritingGraph,
    draft: GraphDraft | None,
    sentence_id: str | None = None,
    *,
    text: str | None = None,
) -> SentenceTrace:
    """From a sentence (by id, or by a fragment that matches exactly one) to what backs it."""
    paragraph, sentence = _find_sentence(draft, sentence_id, text)
    assert draft is not None
    wording = _sentence_text(draft, sentence)
    trace = SentenceTrace(
        sentence_id=sentence.id,
        sentence=wording,
        paragraph=paragraph_label(draft, paragraph),
        node=None,
        evidence=[],
        requirements=[],
        gaps=[],
        added_words=[wording[a:b] for a, b in sentence.added],
        writer=paragraph.writer,
    )
    if sentence.node_id is None:
        trace.note = NOTE_FIXED
        return trace
    index = GraphIndex(graph)
    node = index.nodes.get(sentence.node_id)
    if node is None:
        trace.note = NOTE_LOST if sentence.link_lost else NOTE_GONE
        return trace
    outline = build_outline(graph)
    reach = mark_reachability(graph)
    written_from = node
    if node.kind == "evidence":
        # A sentence written from evidence shows the point it backs; the evidence itself is
        # listed below from the sentence's own unit (3.6 table, 6.3 E2).
        owner = index.parent(node.id)
        if owner is not None and owner in index.nodes:
            node = index.nodes[owner]
    if node.kind in ("point", "main_point", "ask"):
        status = point_status(graph, node.id, index=index, reach=reach)
    elif node.kind == "requirement":
        status = requirement_status(graph, node.id, index=index, reach=reach)
    elif node.kind == "evidence":
        status = node.basis or "stated"
    else:
        status = "open"
    trace.node = TraceNode(
        id=node.id,
        kind=node.kind,
        text=node.text,
        becomes=describe_roles(graph, outline).get(node.id, ""),
        status=status,
        thread=node.thread,
    )
    unit = next(
        (
            u
            for p in outline.paragraphs
            if p.id == paragraph.id
            for u in p.units
            if u.node_id == written_from.id
        ),
        None,
    )
    seen: set[str] = set()
    for evidence_id, phrase in [
        *((k.evidence_id, k.phrase) for k in sentence.links),
        *((e, None) for e in (unit.evidence_ids if unit else [])),
    ]:
        if evidence_id in seen or evidence_id not in index.nodes:
            continue
        seen.add(evidence_id)
        trace.evidence.append(_trace_evidence(graph, index, evidence_id, phrase))
    trace.requirements = [
        TraceRequirement(id=r, text=index.nodes[r].text, quote=_trace_quote(graph, index.nodes[r]))
        for r in index.addresses.get(node.id, [])
    ]
    trace.gaps = [index.nodes[g].text for g in sentence.placeholders if g in index.nodes]
    if sentence.link_lost:
        trace.note = NOTE_LOST
    elif status == "bare":
        trace.note = NOTE_BARE
    return trace


def _trace_quote(graph: WritingGraph, node: GraphNode) -> TraceQuote | None:
    """The words a node quotes, with the source's label and the text around them."""
    if node.quote is None:
        return None
    source = next((s for s in graph.sources if s.id == node.quote.source_id), None)
    if source is None:
        return None
    q = node.quote
    return TraceQuote(
        source_label=source.label,
        locator=locator(q),
        exact=q.exact,
        before=source.text[max(0, q.char_start - QUOTE_CONTEXT) : q.char_start],
        after=source.text[q.char_end : q.char_end + QUOTE_CONTEXT],
    )


def _trace_evidence(
    graph: WritingGraph, index: GraphIndex, evidence_id: str, phrase: str | None
) -> TraceEvidence:
    node = index.nodes[evidence_id]
    quote = _trace_quote(graph, node)
    basis = node.basis or "stated"
    return TraceEvidence(
        id=node.id,
        text=node.text,
        basis=basis,
        phrase=phrase,
        note="You said this" if basis == "stated" else None,
        quote=quote,
    )


def trace_node(graph: WritingGraph, draft: GraphDraft | None, node_id: str) -> NodeTrace:
    """From a node to the sentences written from it and, for evidence, those that link it."""
    if node_id not in {n.id for n in graph.nodes}:
        raise GraphError("unknown_node", f"There is no node {node_id}.", node_id)
    written: list[TracedSentence] = []
    linked: list[TracedSentence] = []
    for p in draft.paragraphs if draft else []:
        for s in p.sentences:
            wording = _sentence_text(draft, s)  # type: ignore[arg-type]
            if s.node_id == node_id:
                written.append(TracedSentence(id=s.id, paragraph_id=p.id, text=wording))
            for k in s.links:
                if k.evidence_id == node_id:
                    linked.append(
                        TracedSentence(id=s.id, paragraph_id=p.id, text=wording, phrase=k.phrase)
                    )
    return NodeTrace(node_id=node_id, written=written, linked=linked)
