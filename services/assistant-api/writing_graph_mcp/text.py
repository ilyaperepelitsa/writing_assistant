"""The one or two plain sentences each tool result carries for the model to read (4.4)."""

from __future__ import annotations

from collections.abc import Sequence

from assistant_api.graph.draft import DraftUpdate, SentenceTrace, TraceRequirement
from assistant_api.graph.findings import Finding
from assistant_api.graph.history import HistoryRead
from assistant_api.graph.models import Issue, WritingGraph
from assistant_api.graph.views import GraphRead, GraphSummary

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


def with_issues(text: str, issues: Sequence[Issue]) -> str:
    """The problems a change set went through with (a quote that was not found), said in words so
    the model can fix them: the set was saved, the quoted detail is kept unconfirmed."""
    if not issues:
        return text
    shown = " ".join(issue.message for issue in issues[:3])
    more = len(issues) - 3
    tail = f" And {more} more." if more > 0 else ""
    return f"{text} Check: {shown}{tail}"


def describe_read(read: GraphRead, missing: Sequence[str]) -> str:
    """'Graph read, version 2.' and the summary, and how much of the draft still needs writing."""
    text = describe(read.summary, missing, "Graph read")
    if read.brief is not None:
        n = len(read.brief.paragraphs)
        if n:
            text += f" {_cap(_n(n))} {_plural(n, 'paragraph needs', 'paragraphs need')} writing."
        else:
            text += " No paragraph needs writing."
    return text


def describe_submit(update: DraftUpdate) -> str:
    """What was taken and, for each paragraph that was not, the reasons, so one fix can be sent."""
    taken = len(update.changed)
    text = (
        f"Draft checked. {taken} {_plural(taken, 'paragraph', 'paragraphs')} accepted, "
        f"{len(update.kept)} unchanged."
    )
    if not update.rejected:
        return text
    n = len(update.rejected)
    text += f" {n} {_plural(n, 'paragraph', 'paragraphs')} rejected and left as {_plural(n, 'it was', 'they were')}:"
    for rejected in update.rejected:
        reasons = "; ".join(f"{e.code} ({e.message})" for e in rejected.errors[:3])
        text += f" {rejected.id}: {reasons}."
    return text


def _requirement_line(need: TraceRequirement) -> str:
    if need.quote is None:
        return need.text
    return f"{need.text} (quoted from {need.quote.source_label}, {need.quote.locator})"


def describe_trace(trace: SentenceTrace) -> str:
    """The sentence, what it says in the graph, and what backs it, with each quote in its source."""
    text = f'{trace.paragraph}: "{trace.sentence}"'
    if trace.node is not None:
        text += f' It says "{trace.node.text}" ({trace.node.becomes}).'
    for e in trace.evidence:
        text += f' Backed by "{e.text}" ({e.basis})'
        if e.quote is not None:
            text += f', quoting "{e.quote.exact}" from {e.quote.source_label}'
        text += "."
    if trace.requirements:
        text += f" Answers: {'; '.join(_requirement_line(r) for r in trace.requirements)}."
    if trace.gaps:
        text += f" Still missing: {'; '.join(trace.gaps)}."
    if trace.added_words:
        text += f" Words the graph does not hold: {', '.join(trace.added_words)}."
    if trace.note:
        text += f" {trace.note}"
    if trace.node is None and not trace.evidence:
        text += " Nothing in the graph backs it."
    return text


def describe_history(read: HistoryRead) -> str:
    """The newest version, or what changed between the two compared."""
    if read.compare is not None:
        c = read.compare
        text = f"History read. Version {c.from_seq} compared with version {c.to_seq}: {c.summary}"
        changed = [f"{p.label} {p.change}" for p in c.paragraphs if p.change != "unchanged"]
        if changed:
            text += f" Draft: {', '.join(changed)}."
        return text
    n = len(read.entries)
    text = f"History read. {_cap(_n(n))} saved {_plural(n, 'version', 'versions')}"
    if read.entries:
        newest = read.entries[0]
        text += f"; the newest is version {newest.seq}: {newest.summary}"
    else:
        text += "."
    return text


def describe_restore(seq: int, update: DraftUpdate, version: int) -> str:
    n = len(update.changed)
    return (
        f"Restored version {seq} as graph version {version}. "
        f"{_cap(_n(n))} {_plural(n, 'paragraph', 'paragraphs')} of the draft changed."
    )


def describe_named(seq: int, label: str) -> str:
    label = label.strip()
    return f'Named version {seq} "{label}".' if label else f"Removed the name of version {seq}."
