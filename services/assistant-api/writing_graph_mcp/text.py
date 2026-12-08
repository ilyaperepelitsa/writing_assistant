"""The one or two plain sentences each tool result carries for the model to read (4.4)."""

from __future__ import annotations

from collections.abc import Sequence

from assistant_api.graph.draft import DraftUpdate
from assistant_api.graph.findings import Finding
from assistant_api.graph.models import WritingGraph
from assistant_api.graph.views import GraphSummary

_WORDS = "no one two three four five six seven eight nine ten eleven twelve".split()


def _n(count: int) -> str:
    return _WORDS[count] if 0 <= count < len(_WORDS) else str(count)


def _cap(text: str) -> str:
    return text[:1].upper() + text[1:]


def _plural(count: int, one: str, many: str) -> str:
    return one if count == 1 else many


def missing_labels(graph: WritingGraph | None, findings: Sequence[Finding] | None) -> list[str]:
    """The labels of the open gaps, in the order the findings list them."""
    if graph is None or findings is None:
        return []
    labels = {n.id: n.label for n in graph.nodes if n.kind == "gap"}
    return [labels[f.node_id] for f in findings if f.code == "open_gap" and f.node_id in labels]


def _points(summary: GraphSummary) -> str:
    points = summary.points
    if not points:
        return "No points yet."
    groups: list[str] = []
    by_status = {
        s: [p for p in points if p.status == s] for s in dict.fromkeys(p.status for p in points)
    }
    for status in ("backed", "open", "bare", "parked", "unplaced"):
        group = by_status.get(status, [])
        n = len(group)
        if not n:
            continue
        if status == "backed":
            groups.append(f"{_n(n)} backed")
        elif status == "open":
            groups.append(f"{_n(n)} waiting on a missing detail")
        elif status == "bare":
            quoted = "; ".join(f'"{p.text}"' for p in group[:3])
            groups.append(f"{_n(n)} with nothing behind {_plural(n, 'it', 'them')} ({quoted})")
        elif status == "parked":
            groups.append(f"{_n(n)} parked")
        else:
            groups.append(f"{_n(n)} not yet placed")
    total = len(points)
    return f"{_cap(_n(total))} {_plural(total, 'point', 'points')}: {', '.join(groups)}."


def _draft(summary: GraphSummary) -> str:
    draft = summary.draft
    if draft.status == "none":
        return "There is no draft yet."
    if draft.status == "in_sync":
        return "The draft is up to date."
    if draft.status == "reordered":
        return "The points were reordered since the draft was written."
    n = max(draft.out_of_date, 1)
    return f"The draft is out of date in {_n(n)} {_plural(n, 'paragraph', 'paragraphs')}."


def describe(summary: GraphSummary, missing: Sequence[str], lead: str = "Graph saved") -> str:
    """For example: 'Graph saved, version 1. Three points: two backed, one with nothing ...'."""
    parts = [f"{lead}, version {summary.version}.", _points(summary)]
    if summary.requirements is not None:
        r = summary.requirements
        parts.append(
            f"Requirements: {r.answered} answered, {r.claimed} claimed, {r.unanswered} unanswered."
        )
    if missing:
        n = len(missing)
        verb = _plural(n, "detail is", "details are")
        parts.append(f"{_cap(_n(n))} {verb} missing: {', '.join(missing)}.")
    parts.append(_draft(summary))
    return " ".join(parts)


def describe_update(update: DraftUpdate) -> str:
    """The board's toast, word for word: 'Draft updated. 1 paragraph rewritten, 4 unchanged.'"""
    changed = len(update.changed)
    text = (
        f"Draft updated. {changed} {_plural(changed, 'paragraph', 'paragraphs')} rewritten, "
        f"{len(update.kept)} unchanged"
    )
    if update.removed:
        text += f", {len(update.removed)} removed"
    return text + "."
