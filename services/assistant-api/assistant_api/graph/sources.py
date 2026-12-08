"""'Copy with sources' (8.5): the draft with a number after each sentence that rests on evidence.

One pass over the sentence map (3.4) in document order. A quoted span is numbered once, by its
source and offsets, so two evidence nodes quoting the same words share a number; evidence the
writer typed (`stated`) is numbered by node. Unconfirmed evidence is in no paragraph (3.2).
"""

from __future__ import annotations

from assistant_api.graph.models import GraphDraft, GraphNode, WritingGraph

STATED = "Stated by the writer, no source"


def _key(node: GraphNode) -> tuple[str, ...] | None:
    if node.quote is not None:
        q = node.quote
        return ("quote", q.source_id, str(q.char_start), str(q.char_end))
    if node.basis == "stated":
        return ("stated", node.id)
    return None


def draft_with_sources(draft: GraphDraft, graph: WritingGraph) -> str:
    """`draft.text` with `[n]` after each sentence resting on a quote, and the quotes listed."""
    nodes = {n.id: n for n in graph.nodes}
    labels = {s.id: s.label for s in graph.sources}
    numbers: dict[tuple[str, ...], int] = {}
    listed: list[str] = []
    marks: list[tuple[int, str]] = []
    sentences = sorted(
        (s for p in draft.paragraphs for s in p.sentences), key=lambda s: s.selector.char_start
    )
    for sentence in sentences:
        refs: list[int] = []
        for link in sentence.links:
            node = nodes.get(link.evidence_id)
            key = _key(node) if node is not None else None
            if key is None:
                continue
            if key not in numbers:
                numbers[key] = len(numbers) + 1
                if node.quote is not None:
                    name = labels.get(node.quote.source_id, "Source")
                    listed.append(f'[{numbers[key]}] {name}: "{node.quote.exact}"')
                else:
                    listed.append(f'[{numbers[key]}] {STATED}: "{node.text}"')
            if numbers[key] not in refs:
                refs.append(numbers[key])
        if refs:
            marks.append((sentence.selector.char_end, "".join(f"[{n}]" for n in refs)))

    text = draft.text
    for at, mark in sorted(marks, reverse=True):
        text = text[:at] + mark + text[at:]
    if not listed:
        return text
    return text + "\n\nSources\n" + "\n".join(listed)
