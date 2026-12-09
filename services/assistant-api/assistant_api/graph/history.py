"""Version history (8.4): every saved state of the graph and the draft, one JSONL file a session.

`compare` and `describe_checkpoint` are pure. `record` and `record_label` append to the file and
are called inside `SessionStore.update_session`, which holds the store's lock; the session's
`history_seq` is the commit point, so `load` ignores any line past it (an orphan left by a crash
between the two writes) and lets a later line with the same `seq` replace an earlier one.
"""

from __future__ import annotations

import difflib
import json
import os
import re
from collections.abc import Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from pydantic import BaseModel

from assistant_api.graph.draft import FIXED, body_words
from assistant_api.graph.evidence import canonical_sha256
from assistant_api.graph.models import (
    GraphDraft,
    GraphNode,
    NodeKind,
    Relation,
    WritingGraph,
)
from assistant_api.graph.outline import build_outline
from assistant_api.graph.rules import GraphError, GraphIndex
from assistant_api.models import WritingSession
from assistant_api.primitives import new_id, now_iso

Cause = Literal["create", "change", "draft", "restore"]
HistoryChannel = Literal["model", "board", "web", "server"]
LABEL_MAX = 40
# Token pairs one compare may look at (see `_Matcher`): about 0.4 s at most, measured. Twenty
# paragraphs of 150 words, each rewritten whole in ordinary wording, cost 2.8 million.
DIFF_BUDGET = 4_000_000

_SESSION_ID = re.compile(r"wg_[A-Za-z0-9_-]{22}")  # secrets.token_urlsafe(16), as service.py makes
_TOKEN = re.compile(r"\S+|\s+")
_NUMBERED = re.compile(r"Paragraph (\d+) of (\d+)")


class Checkpoint(BaseModel):
    seq: int  # 1, 2, 3 ... per session; the history's own counter
    at: str
    cause: Cause
    channel: HistoryChannel
    graph_version: int  # the graph's version after this checkpoint
    revision_id: str | None  # the draft's revision after it; None before a first draft
    ops: list[str]  # operation names of the change set, in first-use order
    summary: str
    restored_from: int | None = None
    graph_hash: str
    words: int | None  # body words of the draft
    graph: WritingGraph  # full snapshot, sources included
    draft: GraphDraft | None  # full snapshot, `previous` emptied


class EdgeRef(BaseModel):
    source: str
    target: str
    relation: Relation


class NodeChange(BaseModel):
    id: str
    kind: NodeKind
    thread: int | None
    change: Literal["added", "removed", "edited", "moved", "restyled", "basis"]
    before: str | None  # text, or a one-line style or basis description
    after: str | None


class DiffRun(BaseModel):
    op: Literal["same", "removed", "added"]
    text: str


class ParagraphDiff(BaseModel):
    paragraph_id: str
    label: str  # "Paragraph 2 of 5", from the later version (the earlier one when removed)
    change: Literal["added", "removed", "rewritten", "moved", "unchanged"]
    runs: list[DiffRun]  # word level; empty when unchanged


class HistoryCompare(BaseModel):
    from_seq: int
    to_seq: int
    nodes: list[NodeChange]  # outline order of the later version, removed nodes last
    edges_added: list[EdgeRef]
    edges_removed: list[EdgeRef]
    style: list[str]
    paragraphs: list[ParagraphDiff]
    words: tuple[int | None, int | None]
    summary: str


class CheckpointSummary(BaseModel):
    """A checkpoint without its snapshots."""

    seq: int
    at: str
    cause: str
    channel: str
    summary: str
    label: str | None
    graph_version: int
    words: int | None
    restored_from: int | None


class HistoryRead(BaseModel):
    session_id: str
    current_seq: int
    entries: list[CheckpointSummary]  # newest first, at most `limit`
    compare: HistoryCompare | None = None


@dataclass
class History:
    current_seq: int
    checkpoints: dict[int, Checkpoint]
    labels: dict[int, str]


# The file


def history_path(store_dir: Path, session_id: str) -> Path:
    """`<store directory>/history/<session_id>.jsonl`; only a graph session's id becomes a path."""
    if not _SESSION_ID.fullmatch(session_id):
        raise GraphError("unknown_session", "There is no writing graph with that id.")
    return Path(store_dir) / "history" / f"{session_id}.jsonl"


def unknown_checkpoint(seq: int) -> GraphError:
    return GraphError("unknown_checkpoint", f"That version is not in the history ({seq}).")


def graph_hash(graph: WritingGraph) -> str:
    """sha256 of the graph JSON, sorted keys, no whitespace, `version` left out.

    The version is left out so a restored graph, which takes the next version number, hashes the
    same as the snapshot it came from.
    """
    return canonical_sha256(graph.model_dump(mode="json", exclude={"version"}))


def _append(path: Path, record: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    line = (json.dumps(record, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    with path.open("a+b") as handle:
        handle.seek(0, os.SEEK_END)
        if handle.tell() > 0:  # a line cut short by a crash must not swallow this one
            handle.seek(-1, os.SEEK_END)
            if handle.read(1) != b"\n":
                line = b"\n" + line
        handle.write(line)
        handle.flush()
        os.fsync(handle.fileno())


def load(store_dir: Path, session: WritingSession) -> History:
    """The checkpoints and names the session points to."""
    path = history_path(store_dir, session.id)
    checkpoints: dict[int, Checkpoint] = {}
    labels: dict[int, str] = {}
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            try:
                raw = json.loads(line)
            except json.JSONDecodeError:  # the tail of a write a crash cut short
                continue
            kind, seq = raw.pop("type", None), raw.get("seq")
            if not isinstance(seq, int) or not 1 <= seq <= session.history_seq:
                continue
            if kind == "checkpoint":
                checkpoints[seq] = Checkpoint.model_validate(raw)
            elif kind == "label":
                labels[seq] = str(raw.get("label", ""))
    named = {seq: label for seq, label in labels.items() if label and seq in checkpoints}
    return History(current_seq=session.history_seq, checkpoints=checkpoints, labels=named)


def record(
    store_dir: Path,
    session: WritingSession,
    *,
    cause: Cause,
    channel: HistoryChannel,
    ops: Iterable[str] = (),
    restored_from: int | None = None,
) -> Checkpoint:
    """Append the session's state as the next checkpoint and point the session at it."""
    path = history_path(store_dir, session.id)
    graph = session.graph
    if graph is None:
        raise GraphError("unknown_session", "There is no writing graph with that id.")
    before = load(store_dir, session).checkpoints.get(session.history_seq)
    draft = session.graph_draft.model_copy(update={"previous": {}}) if session.graph_draft else None
    checkpoint = Checkpoint(
        seq=session.history_seq + 1,
        at=now_iso(),
        cause=cause,
        channel=channel,
        graph_version=graph.version,
        revision_id=draft.revision_id if draft else None,
        ops=list(dict.fromkeys(ops)),
        summary="",
        restored_from=restored_from,
        graph_hash=graph_hash(graph),
        words=body_words(draft) if draft else None,
        graph=graph,
        draft=draft,
    )
    checkpoint.summary = describe_checkpoint(checkpoint, before)
    _append(path, {"type": "checkpoint", **checkpoint.model_dump(mode="json")})
    session.history_seq = checkpoint.seq
    return checkpoint


def record_label(store_dir: Path, session: WritingSession, seq: int, label: str) -> None:
    """Name a version; an empty label removes the name. The last line for a `seq` wins."""
    _append(
        history_path(store_dir, session.id),
        {"type": "label", "seq": seq, "label": label, "at": now_iso()},
    )


def read(
    store_dir: Path,
    session: WritingSession,
    compare_from: int | None = None,
    compare_to: int | None = None,
    limit: int = 30,
) -> HistoryRead:
    found = load(store_dir, session)
    newest = sorted(found.checkpoints, reverse=True)[: max(limit, 1)]
    entries = [summarise(found.checkpoints[seq], found.labels.get(seq)) for seq in newest]
    result = None
    if compare_from is not None:
        to = compare_to if compare_to is not None else found.current_seq
        for seq in (compare_from, to):
            if seq not in found.checkpoints:
                raise unknown_checkpoint(seq)
        result = compare(found.checkpoints[compare_from], found.checkpoints[to])
    return HistoryRead(
        session_id=session.id, current_seq=found.current_seq, entries=entries, compare=result
    )


def summarise(checkpoint: Checkpoint, label: str | None) -> CheckpointSummary:
    return CheckpointSummary(
        seq=checkpoint.seq,
        at=checkpoint.at,
        cause=checkpoint.cause,
        channel=checkpoint.channel,
        summary=checkpoint.summary,
        label=label,
        graph_version=checkpoint.graph_version,
        words=checkpoint.words,
        restored_from=checkpoint.restored_from,
    )


def restored_draft(
    checkpoint: Checkpoint, current: GraphDraft | None, graph_version: int
) -> GraphDraft | None:
    """The snapshot's draft under a new revision, `previous` holding the text it replaces."""
    if checkpoint.draft is None:
        return None
    snapshot = checkpoint.draft
    revision_id = new_id("rev")
    old = _texts(current)
    previous = {
        pid: old[pid] for pid, text in _texts(snapshot).items() if pid in old and old[pid] != text
    }
    paragraphs = [
        p.model_copy(
            update={
                "sentences": [
                    s.model_copy(
                        update={
                            "selector": s.selector.model_copy(update={"revision_id": revision_id})
                        }
                    )
                    for s in p.sentences
                ]
            }
        )
        for p in snapshot.paragraphs
    ]
    in_step = snapshot.graph_version == checkpoint.graph_version
    return snapshot.model_copy(
        deep=True,
        update={
            "revision_id": revision_id,
            "paragraphs": paragraphs,
            "previous": previous,
            "graph_version": graph_version if in_step else snapshot.graph_version,
        },
    )


# Comparing two versions (pure)


class DiffBudget:
    """What one compare may spend on word diffs, in token pairs difflib looks at."""

    def __init__(self, left: int = DIFF_BUDGET) -> None:
        self.left = left


class _OverBudget(Exception):
    pass


class _Matcher(difflib.SequenceMatcher):
    """difflib with a spending limit.

    When two texts share no words, every space still matches every space and each search for the
    longest match walks all of those pairs again: the time grows with the cube of the length (5 s
    at 600 words). Each search is charged for the pairs it may walk before it starts.
    """

    def __init__(self, a: list[str], b: list[str], budget: DiffBudget) -> None:
        self.budget = budget
        super().__init__(None, a, b, autojunk=False)

    def find_longest_match(
        self, alo: int = 0, ahi: int | None = None, blo: int = 0, bhi: int | None = None
    ) -> difflib.Match:
        ahi = len(self.a) if ahi is None else ahi
        places = self.b2j
        cost = ahi - alo + sum(len(places.get(token, ())) for token in self.a[alo:ahi])
        self.budget.left -= cost
        if self.budget.left < 0:
            raise _OverBudget
        return super().find_longest_match(alo, ahi, blo, bhi)


def _plain_opcodes(a: list[str], b: list[str]) -> list[tuple[str, int, int, int, int]]:
    """The fallback past the budget, in linear time: the common start and end, the middle replaced."""
    limit = min(len(a), len(b))
    head = 0
    while head < limit and a[head] == b[head]:
        head += 1
    tail = 0
    while tail < limit - head and a[-1 - tail] == b[-1 - tail]:
        tail += 1
    return [
        ("equal", 0, head, 0, head),
        ("replace", head, len(a) - tail, head, len(b) - tail),
        ("equal", len(a) - tail, len(a), len(b) - tail, len(b)),
    ]


def word_runs(old: str, new: str, budget: DiffBudget | None = None) -> list[DiffRun]:
    """Word-level runs; `same`+`removed` rebuild `old` and `same`+`added` rebuild `new` exactly."""
    a, b = _TOKEN.findall(old), _TOKEN.findall(new)
    try:
        opcodes = _Matcher(a, b, budget if budget is not None else DiffBudget()).get_opcodes()
    except _OverBudget:
        opcodes = _plain_opcodes(a, b)
    runs: list[DiffRun] = []

    def add(op: Literal["same", "removed", "added"], tokens: list[str]) -> None:
        if not tokens:
            return
        text = "".join(tokens)
        if runs and runs[-1].op == op:
            runs[-1] = DiffRun(op=op, text=runs[-1].text + text)
        else:
            runs.append(DiffRun(op=op, text=text))

    for tag, i1, i2, j1, j2 in opcodes:
        if tag == "equal":
            add("same", a[i1:i2])
        else:
            add("removed", a[i1:i2])
            add("added", b[j1:j2])
    return runs


def _texts(draft: GraphDraft | None) -> dict[str, str]:
    if draft is None:
        return {}
    return {p.id: draft.text[p.char_start : p.char_end] for p in draft.paragraphs}


def _body(draft: GraphDraft | None) -> list[tuple[str, str]]:
    texts = _texts(draft)
    return [(p.id, texts[p.id]) for p in draft.paragraphs if p.id not in FIXED] if draft else []


def _in_place(before: list[str], after: list[str]) -> set[str]:
    """Ids that keep their order relative to each other; the rest have moved."""
    matcher = difflib.SequenceMatcher(None, before, after, autojunk=False)
    return {before[m.a + k] for m in matcher.get_matching_blocks() for k in range(m.size)}


def _paragraphs(a: GraphDraft | None, b: GraphDraft | None) -> list[ParagraphDiff]:
    old, new = _body(a), _body(b)
    old_text, new_text = dict(old), dict(new)
    kept = _in_place(
        [pid for pid, _ in old if pid in new_text], [pid for pid, _ in new if pid in old_text]
    )
    diffs: list[ParagraphDiff] = []
    budget = DiffBudget()
    for i, (pid, text) in enumerate(new, 1):
        label = f"Paragraph {i} of {len(new)}"
        if pid not in old_text:
            runs = [DiffRun(op="added", text=text)] if text else []
            diffs.append(ParagraphDiff(paragraph_id=pid, label=label, change="added", runs=runs))
        elif old_text[pid] != text:
            diffs.append(
                ParagraphDiff(
                    paragraph_id=pid,
                    label=label,
                    change="rewritten",
                    runs=word_runs(old_text[pid], text, budget),
                )
            )
        elif pid not in kept:
            runs = [DiffRun(op="same", text=text)]
            diffs.append(ParagraphDiff(paragraph_id=pid, label=label, change="moved", runs=runs))
        else:
            diffs.append(ParagraphDiff(paragraph_id=pid, label=label, change="unchanged", runs=[]))
    for i, (pid, text) in enumerate(old, 1):
        if pid not in new_text:
            runs = [DiffRun(op="removed", text=text)] if text else []
            label = f"Paragraph {i} of {len(old)}"
            diffs.append(ParagraphDiff(paragraph_id=pid, label=label, change="removed", runs=runs))
    return diffs


def _node_order(graph: WritingGraph) -> list[str]:
    order: dict[str, None] = {}
    for paragraph in build_outline(graph).paragraphs:
        for unit in paragraph.units:
            order[unit.node_id] = None
            for evidence_id in unit.evidence_ids:
                order[evidence_id] = None
    for node in sorted(graph.nodes, key=lambda n: n.position):
        order[node.id] = None
    known = {n.id for n in graph.nodes}
    return [nid for nid in order if nid in known]


def _moved(a: WritingGraph, b: WritingGraph) -> set[str]:
    old, new = {n.id: n for n in a.nodes}, {n.id: n for n in b.nodes}
    ia, ib = GraphIndex(a), GraphIndex(b)
    common = [nid for nid in new if nid in old]
    moved = {nid for nid in common if ia.parent(nid) != ib.parent(nid)}
    groups: dict[str | None, list[str]] = {}
    for nid in common:
        if nid not in moved:
            groups.setdefault(ib.parent(nid), []).append(nid)
    for group in groups.values():
        before = sorted(group, key=lambda nid: old[nid].position)
        after = sorted(group, key=lambda nid: new[nid].position)
        moved |= set(group) - _in_place(before, after)
    return moved


def _style_line(node: GraphNode) -> str:
    parts = [f"role: {node.doc_role}"]
    style = node.style
    if style.note:
        parts.append(f"note: {style.note}")
    for name, value in (
        ("sentences", style.sentences),
        ("words per sentence", style.words_per_sentence),
        ("support", style.support),
    ):
        if value is not None:
            parts.append(f"{name}: {value.min} to {value.max}")
    if style.emphasis is not None:
        parts.append(f"emphasis: {style.emphasis}")
    return "; ".join(parts)


def _basis_line(node: GraphNode) -> str:
    basis = node.basis or "none"
    return f'{basis}, quoting "{node.quote.exact}"' if node.quote else basis


_NOUN = {
    "main_point": ("main point", "main points"),
    "point": ("point", "points"),
    "evidence": ("detail", "details"),
    "requirement": ("requirement", "requirements"),
    "ask": ("ask", "asks"),
    "gap": ("missing detail", "missing details"),
}
_VERB = {
    "added": "added",
    "removed": "removed",
    "edited": "edited",
    "moved": "moved",
    "restyled": "restyled",
    "basis": "re-sourced",
}


def _nodes(a: WritingGraph, b: WritingGraph) -> tuple[list[NodeChange], list[tuple[str, str]]]:
    """The node changes, and the (kind, verb) each is counted under in the summary."""
    old, new = {n.id: n for n in a.nodes}, {n.id: n for n in b.nodes}
    moved = _moved(a, b)
    changes: list[NodeChange] = []
    counted: list[tuple[str, str]] = []

    def add(node: GraphNode, change: str, before, after, counted_as: tuple[str, str]) -> None:
        changes.append(
            NodeChange(
                id=node.id,
                kind=node.kind,
                thread=node.thread,
                change=change,
                before=before,
                after=after,
            )
        )
        counted.append(counted_as)

    for nid in _node_order(b):
        n, o = new[nid], old.get(nid)
        if o is None:
            add(n, "added", None, n.text, (n.kind, "added"))
            continue
        if (o.kind, o.text, o.label) != (n.kind, n.text, n.label):
            filled = o.kind == "gap" and n.kind == "evidence"
            add(n, "edited", o.text, n.text, ("gap", "filled") if filled else (n.kind, "edited"))
        if nid in moved:
            add(n, "moved", o.text, n.text, (n.kind, "moved"))
        if (o.doc_role, o.style) != (n.doc_role, n.style):
            add(n, "restyled", _style_line(o), _style_line(n), (n.kind, "restyled"))
        if (o.basis, o.quote) != (n.basis, n.quote) and o.kind == n.kind:
            add(n, "basis", _basis_line(o), _basis_line(n), (n.kind, "re-sourced"))
    for o in a.nodes:
        if o.id not in new:
            add(o, "removed", o.text, None, (o.kind, "removed"))
    return changes, counted


def _edges(a: WritingGraph, b: WritingGraph) -> tuple[list[EdgeRef], list[EdgeRef]]:
    def key(e) -> tuple[str, str, str]:
        return (e.source, e.target, e.relation)

    old, new = {key(e) for e in a.edges}, {key(e) for e in b.edges}
    added = [EdgeRef(source=e.source, target=e.target, relation=e.relation) for e in b.edges]
    removed = [EdgeRef(source=e.source, target=e.target, relation=e.relation) for e in a.edges]
    return (
        [e for e in added if (e.source, e.target, e.relation) not in old],
        [e for e in removed if (e.source, e.target, e.relation) not in new],
    )


_PERSON = {"first_singular": '"I"', "first_plural": '"we"'}


def _style(a: WritingGraph, b: WritingGraph) -> list[str]:
    old, new = a.style, b.style
    lines: list[str] = []

    def quoted(name: str, before: str, after: str) -> None:
        if before != after:
            lines.append(f'{name}: "{after}", was "{before}"')

    quoted("Brief", old.brief, new.brief)
    if old.person != new.person:
        lines.append(f"Person: {_PERSON[new.person]}, was {_PERSON[old.person]}")
    for name, unit, before, after in (
        ("Target length", " words", old.target_words, new.target_words),
        ("Sentences per paragraph", "", old.sentences_per_paragraph, new.sentences_per_paragraph),
        ("Words per sentence", "", old.words_per_sentence, new.words_per_sentence),
        ("Support per point", "", old.support_per_point, new.support_per_point),
    ):
        if before != after:
            lines.append(
                f"{name}: {after.min} to {after.max}{unit}, was {before.min} to {before.max}"
            )
    if old.paragraphs_max != new.paragraphs_max:
        lines.append(f"At most {new.paragraphs_max} paragraphs, was {old.paragraphs_max}")
    quoted("Greeting", old.greeting, new.greeting)
    quoted("Sign-off", old.sign_off, new.sign_off)
    quoted("Title", a.title, b.title)
    quoted("Reader", a.reader, b.reader)
    return lines


def _count(n: int, one: str, many: str) -> str:
    return f"{n} {one if n == 1 else many}"


def _graph_sentence(
    counted: list[tuple[str, str]], edges: tuple[list[EdgeRef], list[EdgeRef]], style: list[str]
) -> str:
    tally: dict[tuple[str, str], int] = {}
    for key in counted:
        tally[key] = tally.get(key, 0) + 1
    phrases = [f"{_count(n, *_NOUN[kind])} {verb}" for (kind, verb), n in tally.items()]
    if not phrases:
        added, removed = edges
        if added:
            phrases.append(f"{_count(len(added), 'link', 'links')} added")
        if removed:
            phrases.append(f"{_count(len(removed), 'link', 'links')} removed")
    if style:
        phrases.append(f"{_count(len(style), 'setting', 'settings')} changed")
    return ", ".join(phrases) + "." if phrases else ""


def _paragraph_sentence(paragraphs: list[ParagraphDiff]) -> str:
    tally: dict[str, int] = {}
    for p in paragraphs:
        tally[p.change] = tally.get(p.change, 0) + 1
    order = [c for c in ("rewritten", "added", "removed", "moved", "unchanged") if c in tally]
    if not order:
        return ""
    first, *rest = order
    words = [f"{_count(tally[first], 'paragraph', 'paragraphs')} {first}"]
    words += [f"{tally[c]} {c}" for c in rest]
    return ", ".join(words) + "."


def compare(a: Checkpoint, b: Checkpoint) -> HistoryCompare:
    nodes, counted = _nodes(a.graph, b.graph)
    edges = _edges(a.graph, b.graph)
    style = _style(a.graph, b.graph)
    paragraphs = _paragraphs(a.draft, b.draft)
    parts = [_graph_sentence(counted, edges, style), _paragraph_sentence(paragraphs)]
    return HistoryCompare(
        from_seq=a.seq,
        to_seq=b.seq,
        nodes=nodes,
        edges_added=edges[0],
        edges_removed=edges[1],
        style=style,
        paragraphs=paragraphs,
        words=(a.words, b.words),
        summary=" ".join(p for p in parts if p) or "No changes.",
    )


def _numbered(paragraphs: list[ParagraphDiff], change: str) -> str:
    """ "Paragraph 2 of 5 rewritten." or "Paragraphs 2 and 4 of 5 rewritten." """
    found = [_NUMBERED.fullmatch(p.label) for p in paragraphs]
    numbers = [m.group(1) for m in found if m]
    total = next((m.group(2) for m in found if m), "?")
    if len(numbers) == 1:
        return f"Paragraph {numbers[0]} of {total} {change}."
    listed = ", ".join(numbers[:-1]) + f" and {numbers[-1]}"
    return f"Paragraphs {listed} of {total} {change}."


def describe_checkpoint(checkpoint: Checkpoint, before: Checkpoint | None) -> str:
    """One line for the history list, from the cause and the difference with the version before."""
    if checkpoint.cause == "restore":
        return f"Restored version {checkpoint.restored_from}."
    if checkpoint.cause == "create" or before is None:
        points = sum(1 for n in checkpoint.graph.nodes if n.kind == "point")
        opening = "Created with" if checkpoint.cause == "create" else "Saved with"
        line = f"{opening} {_count(points, 'point', 'points')}."
        if checkpoint.words is not None:
            first = "First draft" if checkpoint.cause == "create" else "Draft"
            line += f" {first}, {checkpoint.words} words."
        return line
    if checkpoint.cause == "change":
        _, counted = _nodes(before.graph, checkpoint.graph)
        edges = _edges(before.graph, checkpoint.graph)
        style = _style(before.graph, checkpoint.graph)
        return _graph_sentence(counted, edges, style) or "No visible change."
    paragraphs = _paragraphs(before.draft, checkpoint.draft)
    parts = [
        _numbered([p for p in paragraphs if p.change == change], change)
        for change in ("rewritten", "added", "removed")
        if any(p.change == change for p in paragraphs)
    ]
    if not parts and any(p.change == "moved" for p in paragraphs):
        moved = sum(1 for p in paragraphs if p.change == "moved")
        parts.append(f"{_count(moved, 'paragraph', 'paragraphs')} moved.")
    return " ".join(parts) or "Draft brought up to date."
