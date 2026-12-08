"""Structural rules of the writing graph (2.3, 2.4) and the structure helpers the rules need."""

from __future__ import annotations

from collections import Counter, defaultdict

from assistant_api.graph.models import (
    MAX_NODE_TEXT,
    MAX_NODES,
    MAX_SOURCE_CHARS,
    MAX_SOURCES,
    MAX_THREADS,
    GraphNode,
    IntRange,
    WritingGraph,
)
from assistant_api.graph.evidence import verify_quote_ref
from assistant_api.graph.profiles import ID_PREFIX

Problem = tuple[str, str, str | None]


class GraphError(Exception):
    """A rule failure that stops a change, a load or a tool call."""

    def __init__(
        self, code: str, message: str, node_id: str | None = None, *, index: int | None = None
    ) -> None:
        super().__init__(f"{code}: {message}")
        self.code = code
        self.message = message
        self.node_id = node_id
        self.index = index


ALLOWED_RELATIONS: frozenset[tuple[str, str, str]] = frozenset(
    {
        ("supports", "point", "main_point"),
        ("supports", "point", "point"),
        ("supports", "evidence", "point"),
        ("supports", "evidence", "main_point"),
        ("supports", "evidence", "ask"),
        ("addresses", "point", "requirement"),
        ("leads_to", "main_point", "ask"),
        ("needs", "main_point", "gap"),
        ("needs", "point", "gap"),
        ("needs", "ask", "gap"),
    }
)

ALLOWED_ROLES: dict[str, frozenset[str]] = {
    "main_point": frozenset({"opening"}),
    "top_point": frozenset({"paragraph", "sentence", "omit"}),
    "child_point": frozenset({"sentence", "bullet", "paragraph", "omit"}),
    "loose_point": frozenset({"paragraph", "sentence", "bullet", "omit"}),
    "evidence": frozenset({"sentence", "bullet", "backing", "omit"}),
    "requirement": frozenset({"backing"}),
    "ask": frozenset({"closing"}),
    "gap": frozenset({"placeholder"}),
}

# Bounds of the existing ParagraphPlan (1.2), used for every style range.
SENTENCE_BOUNDS = (1, 16)
WORD_BOUNDS = (3, 60)
SUPPORT_BOUNDS = (0, 6)
PARAGRAPHS_MAX_BOUNDS = (2, 9)


class GraphIndex:
    """Lookups derived from the edges: parents, children, placement (2.3)."""

    def __init__(self, graph: WritingGraph) -> None:
        self.graph = graph
        self.nodes: dict[str, GraphNode] = {n.id: n for n in graph.nodes}
        self.main_id = next((n.id for n in graph.nodes if n.kind == "main_point"), None)
        self.ask_id = next((n.id for n in graph.nodes if n.kind == "ask"), None)
        self.home: dict[str, str] = {}
        self.supports: dict[str, list[str]] = defaultdict(list)
        self.addresses: dict[str, list[str]] = defaultdict(list)
        self.addressed_by: dict[str, list[str]] = defaultdict(list)
        for edge in graph.edges:
            source = self.nodes.get(edge.source)
            target = self.nodes.get(edge.target)
            if source is None or target is None:
                continue
            if edge.relation == "supports" and source.kind in ("point", "evidence"):
                self.supports[source.id].append(target.id)
                self.home.setdefault(source.id, target.id)
            elif edge.relation == "needs" and target.kind == "gap":
                self.home.setdefault(target.id, source.id)
            elif edge.relation == "addresses":
                self.addresses[source.id].append(target.id)
                self.addressed_by[target.id].append(source.id)
        order = {n.id: i for i, n in enumerate(graph.nodes)}
        children: dict[str, list[str]] = defaultdict(list)
        for child, parent in self.home.items():
            children[parent].append(child)
        self._children = {
            parent: sorted(ids, key=lambda i: (self.nodes[i].position, order[i]))
            for parent, ids in children.items()
        }

    def kind(self, node_id: str) -> str:
        return self.nodes[node_id].kind

    def parent(self, node_id: str) -> str | None:
        return self.home.get(node_id)

    def children(self, node_id: str) -> list[str]:
        return self._children.get(node_id, [])

    def is_top_level(self, node_id: str) -> bool:
        node = self.nodes.get(node_id)
        return (
            node is not None
            and node.kind == "point"
            and self.main_id is not None
            and self.home.get(node_id) == self.main_id
        )

    def chain(self, node_id: str) -> list[str]:
        """Ancestors of a node, nearest first. Stops at a loop."""
        seen = {node_id}
        out: list[str] = []
        current = self.home.get(node_id)
        while current is not None and current not in seen:
            out.append(current)
            seen.add(current)
            current = self.home.get(current)
        return out

    def is_placed(self, node_id: str) -> bool:
        if node_id in (self.main_id, self.ask_id):
            return True
        return any(a in (self.main_id, self.ask_id) for a in self.chain(node_id))

    def top_point(self, node_id: str) -> str | None:
        """The top-level point a node sits under (itself included), if any."""
        for candidate in [node_id, *self.chain(node_id)]:
            if self.is_top_level(candidate):
                return candidate
        return None

    def place(self, node_id: str) -> str:
        """The row of table 2.5 that applies to this node."""
        kind = self.kind(node_id)
        if kind != "point":
            return kind
        parent = self.home.get(node_id)
        if parent is not None and parent == self.main_id:
            return "top_point"
        if parent is not None and self.nodes[parent].kind == "point":
            return "child_point"
        return "loose_point"


def _group_key(index: GraphIndex, node: GraphNode) -> tuple[str, str]:
    parent = index.parent(node.id)
    return ("child", parent) if parent is not None else ("root", node.kind)


def renumber_positions(graph: WritingGraph) -> None:
    """Make sibling positions dense 0..n-1, keeping their current order."""
    index = GraphIndex(graph)
    groups: dict[tuple[str, str], list[tuple[int, int, GraphNode]]] = defaultdict(list)
    for order, node in enumerate(graph.nodes):
        groups[_group_key(index, node)].append((node.position, order, node))
    for members in groups.values():
        for position, (_p, _o, node) in enumerate(sorted(members, key=lambda m: (m[0], m[1]))):
            node.position = position


def assign_threads(graph: WritingGraph) -> None:
    """Top-level points keep their thread; a new one takes the lowest free number 1..5 (2.10)."""
    index = GraphIndex(graph)
    tops = sorted((n for n in graph.nodes if index.is_top_level(n.id)), key=lambda n: n.position)
    top_ids = {n.id for n in tops}
    for node in graph.nodes:
        if node.id not in top_ids:
            node.thread = None
    used: set[int] = set()
    waiting: list[GraphNode] = []
    for node in tops:
        if node.thread is not None and 1 <= node.thread <= MAX_THREADS and node.thread not in used:
            used.add(node.thread)
        else:
            waiting.append(node)
    for node in waiting:
        free = [t for t in range(1, MAX_THREADS + 1) if t not in used]
        node.thread = free[0] if free else None
        if node.thread is not None:
            used.add(node.thread)


def _range_problem(name: str, value: IntRange | None, bounds: tuple[int, int]) -> str | None:
    if value is None:
        return None
    low, high = bounds
    if value.min > value.max or value.min < low or value.max > high:
        return f"{name} {value.min} to {value.max} is outside {low} to {high}."
    return None


def validate_graph(graph: WritingGraph) -> list[Problem]:
    """Every structural problem, as (code, message, node_id). Never raises for a rule failure."""
    out: list[Problem] = []
    index = GraphIndex(graph)
    nodes = index.nodes

    # Limits (2.2).
    if len(graph.nodes) > MAX_NODES:
        out.append(("too_many_nodes", f"{len(graph.nodes)} nodes; at most {MAX_NODES}.", None))
    if len(graph.sources) > MAX_SOURCES:
        out.append(
            ("too_many_sources", f"{len(graph.sources)} sources; at most {MAX_SOURCES}.", None)
        )
    for source in graph.sources:
        if len(source.text) > MAX_SOURCE_CHARS:
            out.append(
                (
                    "source_too_long",
                    f"Source {source.label!r} is over {MAX_SOURCE_CHARS} characters.",
                    None,
                )
            )
    for node in graph.nodes:
        if len(node.text) > MAX_NODE_TEXT:
            out.append(("text_too_long", f"Text is over {MAX_NODE_TEXT} characters.", node.id))

    # Identity.
    for label, ids in (
        ("node", [n.id for n in graph.nodes]),
        ("edge", [e.id for e in graph.edges]),
        ("source", [s.id for s in graph.sources]),
    ):
        for value, count in Counter(ids).items():
            if count > 1:
                out.append(
                    ("duplicate_id", f"The {label} id {value} is used {count} times.", value)
                )
    for node in graph.nodes:
        prefixes = {ID_PREFIX[node.kind]}
        if node.kind == "evidence":
            prefixes.add(ID_PREFIX["gap"])  # a filled gap keeps its id
        if not any(node.id.startswith(p + "_") for p in prefixes):
            out.append(
                ("bad_id", f"A {node.kind} id must start with {ID_PREFIX[node.kind]}_.", node.id)
            )

    # Edges (2.3).
    seen_edges: set[tuple[str, str, str]] = set()
    for edge in graph.edges:
        missing = [end for end in (edge.source, edge.target) if end not in nodes]
        if missing:
            out.append(
                ("unknown_node", f"Edge {edge.id} points at unknown node {missing[0]}.", missing[0])
            )
            continue
        key = (edge.source, edge.target, edge.relation)
        if key in seen_edges:
            out.append(
                (
                    "duplicate_edge",
                    f"{edge.relation} from {edge.source} to {edge.target} is there twice.",
                    edge.source,
                )
            )
        seen_edges.add(key)
        kinds = (edge.relation, nodes[edge.source].kind, nodes[edge.target].kind)
        if kinds not in ALLOWED_RELATIONS:
            out.append(
                (
                    "relation_not_allowed",
                    f"{kinds[1]} cannot {kinds[0].replace('_', ' ')} {kinds[2]}.",
                    edge.source,
                )
            )

    counts = Counter(n.kind for n in graph.nodes)
    leads_to = [e for e in graph.edges if e.relation == "leads_to"]
    if counts["main_point"] != 1:
        out.append(
            ("required_node", f"There must be one main point, not {counts['main_point']}.", None)
        )
    if counts["ask"] != 1:
        out.append(("required_node", f"There must be one ask, not {counts['ask']}.", None))
    if len(leads_to) != 1 or (
        leads_to[0].source != index.main_id or leads_to[0].target != index.ask_id
    ):
        out.append(("required_node", "The main point must lead to the ask exactly once.", None))

    # Tree shape among points.
    for node in graph.nodes:
        if node.kind == "point" and len(index.supports.get(node.id, [])) > 1:
            out.append(("second_parent", "A point can support only one thing.", node.id))
    in_cycle: set[str] = set()
    for node in graph.nodes:
        if node.kind != "point" or node.id in in_cycle:
            continue
        path = [node.id]
        current = index.parent(node.id)
        while current is not None and nodes[current].kind == "point":
            if current in path:
                loop = path[path.index(current) :]
                in_cycle.update(loop)
                out.append(("cycle", "These points support each other in a circle.", current))
                break
            path.append(current)
            current = index.parent(current)
    for node in graph.nodes:
        parent = index.parent(node.id)
        if node.kind != "point" or node.id in in_cycle or parent is None:
            continue
        if nodes[parent].kind == "point" and index.place(parent) == "child_point":
            out.append(("too_deep", "A point cannot sit under a child point.", node.id))

    # Threads.
    tops = [n for n in graph.nodes if index.is_top_level(n.id)]
    if len(tops) > MAX_THREADS:
        out.append(
            (
                "too_many_threads",
                f"{len(tops)} top-level points; at most {MAX_THREADS}.",
                tops[MAX_THREADS].id,
            )
        )
    top_ids = {n.id for n in tops}
    seen_threads: set[int] = set()
    for node in sorted(graph.nodes, key=lambda n: n.position):
        if node.id not in top_ids:
            if node.thread is not None:
                out.append(("thread_invalid", "Only top-level points carry a thread.", node.id))
            continue
        if node.thread is None or not 1 <= node.thread <= MAX_THREADS:
            out.append(("thread_invalid", f"Thread must be 1 to {MAX_THREADS}.", node.id))
        elif node.thread in seen_threads:
            out.append(("thread_invalid", f"Thread {node.thread} is used twice.", node.id))
        else:
            seen_threads.add(node.thread)

    # Gaps.
    owners = Counter(e.target for e in graph.edges if e.relation == "needs" and e.source in nodes)
    for node in graph.nodes:
        if node.kind == "gap" and owners[node.id] != 1:
            out.append(
                ("gap_owner", f"A gap needs exactly one owner, not {owners[node.id]}.", node.id)
            )

    # Roles (2.5).
    for node in graph.nodes:
        if node.doc_role == "auto":
            continue
        if node.doc_role not in ALLOWED_ROLES[index.place(node.id)]:
            out.append(
                ("role_not_allowed", f"A {node.kind} here cannot be {node.doc_role}.", node.id)
            )

    # Quotes (2.6): a damaged store fails closed.
    sources = {s.id: s for s in graph.sources}
    for node in graph.nodes:
        if node.quote is None:
            continue
        source = sources.get(node.quote.source_id)
        if source is None or verify_quote_ref(source, node.quote) is not None:
            out.append(("quote_invalid", "This quote no longer matches its source.", node.id))

    # Style (2.8).
    style = graph.style
    doc_problems = [
        _range_problem("Target words", style.target_words, (0, 10**6)),
        _range_problem("Sentences per paragraph", style.sentences_per_paragraph, SENTENCE_BOUNDS),
        _range_problem("Words per sentence", style.words_per_sentence, WORD_BOUNDS),
        _range_problem("Support per point", style.support_per_point, SUPPORT_BOUNDS),
    ]
    low, high = PARAGRAPHS_MAX_BOUNDS
    if not low <= style.paragraphs_max <= high:
        doc_problems.append(f"Paragraphs {style.paragraphs_max} is outside {low} to {high}.")
    out.extend(("style_out_of_bounds", p, None) for p in doc_problems if p)
    for node in graph.nodes:
        for problem in (
            _range_problem("Sentences", node.style.sentences, SENTENCE_BOUNDS),
            _range_problem("Words per sentence", node.style.words_per_sentence, WORD_BOUNDS),
            _range_problem("Support", node.style.support, SUPPORT_BOUNDS),
        ):
            if problem:
                out.append(("style_out_of_bounds", problem, node.id))

    return out


def check_graph(graph: WritingGraph) -> None:
    """Raise GraphError for the first problem validate_graph finds."""
    problems = validate_graph(graph)
    if problems:
        code, message, node_id = problems[0]
        raise GraphError(code, message, node_id)
