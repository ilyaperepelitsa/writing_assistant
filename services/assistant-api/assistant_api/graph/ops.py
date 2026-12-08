"""Change sets (2.10): applied in order to a copy, all or nothing, one version step per set."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from pydantic import TypeAdapter, ValidationError

from assistant_api.graph.evidence import (
    Channel,
    QuoteError,
    basis_after_text_edit,
    initial_basis,
    make_quote_ref,
    make_source,
)
from assistant_api.graph.models import (
    MAX_CHANGES,
    MAX_NODE_TEXT,
    MAX_SOURCE_CHARS,
    AddEvidence,
    AddGap,
    AddPoint,
    AddRequirement,
    AddSource,
    Change,
    ChangeResult,
    Confirm,
    Connect,
    Disconnect,
    Edit,
    FillGap,
    GraphEdge,
    GraphNode,
    Issue,
    Move,
    NodeStyle,
    QuoteIn,
    QuoteRef,
    Remove,
    SetDocument,
    SetStyle,
    StyleBrief,
    WritingGraph,
)
from assistant_api.graph.profiles import ID_PREFIX
from assistant_api.graph.rules import (
    GraphError,
    GraphIndex,
    assign_threads,
    check_graph,
    renumber_positions,
)
from assistant_api.primitives import new_id, now_iso

_CHANGE = TypeAdapter(Change)
_QUOTABLE = ("evidence", "requirement")


def parse_change(value: Any, index: int) -> Any:
    """A Change model from a model or a dict; a bad payload is a GraphError naming the index."""
    try:
        return _CHANGE.validate_python(
            value.model_dump() if hasattr(value, "model_dump") else value
        )
    except ValidationError as exc:
        first = exc.errors()[0]
        where = ".".join(str(p) for p in first["loc"])
        code = "invalid_change"
        if "style" in first["loc"]:
            code = "style_out_of_bounds"
        elif first["type"] == "string_too_long":
            code = "text_too_long"
        raise GraphError(code, f"{where}: {first['msg']}", index=index) from None


def apply_changes(
    graph: WritingGraph,
    changes: Sequence[Any],
    *,
    expected_version: int,
    channel: Channel,
    limit: int | None = MAX_CHANGES,
) -> tuple[WritingGraph, ChangeResult]:
    """Apply a change set to a copy of `graph`; the input is never modified.

    `limit=None` is for `create_graph` only: a whole payload is one set, however long (3.1);
    MAX_NODES and MAX_SOURCES still bound it.
    """
    if expected_version != graph.version:
        raise GraphError(
            "version_conflict", f"expected {expected_version}, current {graph.version}"
        )
    if limit is not None and len(changes) > limit:
        raise GraphError("too_many_changes", f"{len(changes)} changes in one set; at most {limit}.")
    run = _Run(graph.model_copy(deep=True), channel)
    for index, raw in enumerate(changes):
        run.index = index
        try:
            change = parse_change(raw, index)
            run.apply(change)
            renumber_positions(run.graph)
            assign_threads(run.graph)
            check_graph(run.graph)
        except GraphError as exc:
            raise GraphError(exc.code, exc.message, exc.node_id, index=index) from None
    stamp = now_iso()
    for node in run.graph.nodes:
        if node.id in run.touched:
            node.updated_at = stamp
    run.graph.version = graph.version + 1
    return run.graph, ChangeResult(
        version=run.graph.version, created=run.created, issues=run.issues
    )


class _Run:
    def __init__(self, graph: WritingGraph, channel: Channel) -> None:
        self.graph = graph
        self.channel = channel
        self.producer = "model" if channel == "model" else "writer"
        self.created: dict[str, str] = {}
        self.issues: list[Issue] = []
        self.touched: set[str] = set()
        self.index = 0

    # Lookups.

    def resolve(self, value: str) -> str:
        return self.created.get(value, value)

    def node(self, value: str) -> GraphNode:
        node_id = self.resolve(value)
        for node in self.graph.nodes:
            if node.id == node_id:
                return node
        raise GraphError("unknown_node", f"There is no node {value}.", node_id)

    def remember(self, ref: str | None, new_id_: str) -> None:
        if ref is None:
            return
        if ref in self.created:
            raise GraphError("duplicate_id", f"The ref {ref} is used twice in this set.")
        self.created[ref] = new_id_

    @staticmethod
    def check_text(text: str) -> None:
        if len(text) > MAX_NODE_TEXT:
            raise GraphError("text_too_long", f"Text is over {MAX_NODE_TEXT} characters.")

    def new_node(self, kind: str, text: str, **fields: Any) -> GraphNode:
        self.check_text(text)
        node = GraphNode(
            id=new_id(ID_PREFIX[kind]), kind=kind, text=text, producer=self.producer, **fields
        )
        self.graph.nodes.append(node)
        self.touched.add(node.id)
        return node

    def edge(self, source: str, target: str, relation: str) -> GraphEdge:
        edge = GraphEdge(source=source, target=target, relation=relation, producer=self.producer)
        self.graph.edges.append(edge)
        return edge

    def quote(self, value: QuoteIn, node_id: str) -> QuoteRef | None:
        """A verified quote, or None plus an issue: a failed quote never fails the set (2.6)."""
        source_id = self.resolve(value.source)
        source = next((s for s in self.graph.sources if s.id == source_id), None)
        if source is None:
            self.issue("quote_not_found", f"There is no source {value.source}.", node_id)
            return None
        try:
            return make_quote_ref(source, value.exact, value.prefix, value.suffix)
        except QuoteError as exc:
            if exc.code != "quote_not_found":
                self.issue(exc.code, exc.message, node_id)
                return None
        try:
            return make_quote_ref(
                source, value.exact, value.prefix, value.suffix, flexible_whitespace=True
            )
        except QuoteError as exc:
            self.issue(exc.code, exc.message, node_id)
            return None

    def issue(self, code: str, message: str, node_id: str | None) -> None:
        self.issues.append(Issue(code=code, message=message, node_id=node_id, change=self.index))

    # Sibling order.

    def siblings(self, node: GraphNode) -> list[str]:
        index = GraphIndex(self.graph)
        parent = index.parent(node.id)
        if parent is not None:
            group = index.children(parent)
        else:
            group = [
                n.id
                for n in sorted(self.graph.nodes, key=lambda n: n.position)
                if n.kind == node.kind and index.parent(n.id) is None
            ]
        return [i for i in group if i != node.id]

    def place(self, node: GraphNode, after: str | None = None, first: bool = False) -> None:
        """Put `node` after a sibling, first, or last among its siblings."""
        siblings = [self.node(i) for i in self.siblings(node)]
        if after is not None:
            anchor = self.resolve(after)
            self.node(anchor)
            if anchor not in {s.id for s in siblings}:
                raise GraphError("not_a_sibling", f"{after} is not beside {node.id}.", node.id)
            slot = next(s.position for s in siblings if s.id == anchor) + 1
        elif first:
            slot = 0
        else:
            node.position = max((s.position for s in siblings), default=-1) + 1
            return
        for sibling in siblings:
            if sibling.position >= slot:
                sibling.position += 1
        node.position = slot

    # Operations.

    def apply(self, change: Any) -> None:
        getattr(self, "op_" + change.op)(change)

    def op_add_source(self, c: AddSource) -> None:
        if len(c.text) > MAX_SOURCE_CHARS:
            raise GraphError("source_too_long", f"Source is over {MAX_SOURCE_CHARS} characters.")
        source = make_source(c.label, c.kind, c.text, added_by=self.producer)
        self.graph.sources.append(source)
        self.remember(c.ref, source.id)

    def op_add_point(self, c: AddPoint) -> None:
        parent = self.node(c.parent).id
        addresses = [self.node(r).id for r in c.addresses]
        node = self.new_node(
            "point", c.text, doc_role=c.doc_role, style=c.style or NodeStyle(), label=c.label
        )
        self.remember(c.ref, node.id)
        self.edge(node.id, parent, "supports")
        for requirement in addresses:
            self.edge(node.id, requirement, "addresses")
        self.place(node, c.after)

    def op_add_evidence(self, c: AddEvidence) -> None:
        targets = [self.node(t).id for t in c.supports]
        node = self.new_node("evidence", c.text, doc_role=c.doc_role)
        self.remember(c.ref, node.id)
        node.quote = self.quote(c.quote, node.id) if c.quote else None
        node.basis = initial_basis(self.channel, node.quote)
        for target in targets:
            self.edge(node.id, target, "supports")
        self.place(node, c.after)

    def op_add_requirement(self, c: AddRequirement) -> None:
        node = self.new_node("requirement", c.text)
        self.remember(c.ref, node.id)
        node.quote = self.quote(c.quote, node.id) if c.quote else None
        node.basis = initial_basis(self.channel, node.quote)
        self.place(node)

    def op_add_gap(self, c: AddGap) -> None:
        owner = self.node(c.on).id
        node = self.new_node("gap", c.question, label=c.label)
        self.remember(c.ref, node.id)
        self.edge(owner, node.id, "needs")
        self.place(node)

    def op_edit(self, c: Edit) -> None:
        node = self.node(c.id)
        if (c.quote is not None or c.clear_quote) and node.kind not in _QUOTABLE:
            raise GraphError("not_allowed_here", f"A {node.kind} cannot carry a quote.", node.id)
        if c.text is not None and c.text != node.text:
            self.check_text(c.text)
            node.text = c.text
            if node.basis is not None:
                node.basis = basis_after_text_edit(node.basis, self.channel)
        if c.label is not None:
            node.label = c.label
        if c.doc_role is not None:
            node.doc_role = c.doc_role
        if c.clear_quote and node.quote is not None:
            node.quote = None
            node.basis = initial_basis(self.channel, None)
        if c.quote is not None:
            ref = self.quote(c.quote, node.id)
            if ref is not None:
                node.quote = ref
                node.basis = "quoted"
        node.producer = self.producer
        self.touched.add(node.id)

    def op_set_style(self, c: SetStyle) -> None:
        try:
            if c.id is None:
                merged = {**self.graph.style.model_dump(), **c.style}
                self.graph.style = StyleBrief.model_validate(merged)
                return
            node = self.node(c.id)
            node.style = NodeStyle.model_validate(c.style)
        except ValidationError as exc:
            first = exc.errors()[0]
            code = "invalid_change" if first["type"] == "extra_forbidden" else "style_out_of_bounds"
            where = ".".join(str(p) for p in first["loc"])
            raise GraphError(code, f"style {where}: {first['msg']}", c.id) from None
        self.touched.add(node.id)

    def op_move(self, c: Move) -> None:
        node = self.node(c.id)
        if c.to is not None:
            target = self.node(c.to).id
            self.rehome(node, target)
        if c.to is not None or c.after is not None or c.first:
            self.place(node, c.after, c.first)
        self.touched.add(node.id)

    def rehome(self, node: GraphNode, target: str) -> None:
        edges = self.graph.edges
        if node.kind == "gap":
            home = next((e for e in edges if e.relation == "needs" and e.target == node.id), None)
            if home is None:
                self.edge(target, node.id, "needs")
            else:
                home.source, home.producer = target, self.producer
            return
        if node.kind not in ("point", "evidence"):
            raise GraphError(
                "not_allowed_here", f"A {node.kind} has no parent to move to.", node.id
            )
        supports = [e for e in edges if e.relation == "supports" and e.source == node.id]
        for extra in supports[1:]:
            if extra.target == target:
                edges.remove(extra)
        if supports:
            supports[0].target, supports[0].producer = target, self.producer
        else:
            self.edge(node.id, target, "supports")

    def op_connect(self, c: Connect) -> None:
        source, target = self.node(c.source).id, self.node(c.target).id
        if any(
            e.source == source and e.target == target and e.relation == c.relation
            for e in self.graph.edges
        ):
            raise GraphError(
                "duplicate_edge",
                f"{c.relation} from {source} to {target} is there already.",
                source,
            )
        self.edge(source, target, c.relation)
        self.touched.add(source)

    def op_disconnect(self, c: Disconnect) -> None:
        source, target = self.node(c.source).id, self.node(c.target).id
        edge = next(
            (
                e
                for e in self.graph.edges
                if e.source == source and e.target == target and e.relation == c.relation
            ),
            None,
        )
        if edge is None:
            raise GraphError(
                "unknown_edge", f"There is no {c.relation} from {source} to {target}.", source
            )
        self.graph.edges.remove(edge)
        self.touched.add(source)

    def op_fill_gap(self, c: FillGap) -> None:
        node = self.node(c.id)
        if node.kind != "gap":
            raise GraphError("not_allowed_here", f"{node.id} is not a gap.", node.id)
        self.check_text(c.text)
        needs = next(
            (e for e in self.graph.edges if e.relation == "needs" and e.target == node.id), None
        )
        if needs is None:
            raise GraphError("gap_owner", "This gap has no owner to support.", node.id)
        owner = needs.source
        needs.source, needs.target, needs.relation = node.id, owner, "supports"
        needs.producer = self.producer
        node.kind = "evidence"
        node.text = c.text
        node.doc_role = "auto"
        node.quote = self.quote(c.quote, node.id) if c.quote else None
        node.basis = initial_basis(self.channel, node.quote)
        node.producer = self.producer
        self.touched.add(node.id)

    def op_confirm(self, c: Confirm) -> None:
        if self.channel != "board":
            raise GraphError("not_allowed_here", "Only the writer can confirm a fact.", c.id)
        node = self.node(c.id)
        if node.kind not in _QUOTABLE:
            raise GraphError("not_allowed_here", f"A {node.kind} has no basis.", node.id)
        if node.basis == "unconfirmed":
            node.basis = "stated"
        self.touched.add(node.id)

    def op_remove(self, c: Remove) -> None:
        node = self.node(c.id)
        if node.kind in ("main_point", "ask"):
            raise GraphError(
                "cannot_remove_required", f"The {node.kind} cannot be removed.", node.id
            )
        index = GraphIndex(self.graph)
        doomed = {node.id}
        queue = [node.id]
        while queue:
            current = queue.pop()
            for child in index.children(current):
                if child not in doomed and (c.children == "delete" or index.kind(child) == "gap"):
                    doomed.add(child)
                    queue.append(child)
        self.graph.edges = [
            e for e in self.graph.edges if e.source not in doomed and e.target not in doomed
        ]
        self.graph.nodes = [n for n in self.graph.nodes if n.id not in doomed]

    def op_set_document(self, c: SetDocument) -> None:
        if c.title is not None:
            self.graph.title = c.title
        if c.reader is not None:
            self.graph.reader = c.reader
