"""A small builder for valid writing graphs, shared by the graph test files.

    b = GraphBuilder("email")
    a = b.point("The billing data is not ready.")
    b.evidence("Eleven accounts still fail.", a)
    graph = b.build()

Ids are generated; tests read them from the builder's return values.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable
from pathlib import Path

from assistant_api.graph.models import (
    GraphEdge,
    GraphNode,
    NodeStyle,
    QuoteRef,
    SourceText,
    WritingGraph,
)
from assistant_api.graph.profiles import ID_PREFIX, default_style
from assistant_api.graph.rules import assign_threads, renumber_positions
from assistant_api.graph.service import CreatePayload


from assistant_api.primitives import new_id

FIXTURES = Path(__file__).resolve().parents[1] / "writing_graph_mcp" / "fixtures"


def load_fixture(name: str) -> CreatePayload:
    """A 6.2 fixture as the create payload ChatGPT would send."""
    raw = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    return CreatePayload.model_validate(raw)


class GraphBuilder:
    def __init__(
        self,
        doc_type: str = "email",
        *,
        main: str = "We should move the launch to March.",
        ask: str = "Please approve the March date.",
        title: str = "Move the launch",
        **style: object,
    ) -> None:
        self.graph = WritingGraph(
            doc_type=doc_type,  # type: ignore[arg-type]
            title=title,
            style=default_style(doc_type).model_copy(update=style),  # type: ignore[arg-type]
        )
        self._order = 0
        self.main = self._node("main_point", main)
        self.ask = self._node("ask", ask)
        self.edge(self.main, self.ask, "leads_to")

    def _node(self, kind: str, text: str, **fields: object) -> str:
        self._order += 1
        node = GraphNode(
            id=new_id(ID_PREFIX[kind]),
            kind=kind,  # type: ignore[arg-type]
            text=text,
            producer="writer",
            position=self._order,
            **fields,  # type: ignore[arg-type]
        )
        self.graph.nodes.append(node)
        return node.id

    def edge(self, source: str, target: str, relation: str) -> str:
        edge = GraphEdge(source=source, target=target, relation=relation, producer="writer")  # type: ignore[arg-type]
        self.graph.edges.append(edge)
        return edge.id

    def node(self, node_id: str) -> GraphNode:
        return next(n for n in self.graph.nodes if n.id == node_id)

    def point(
        self,
        text: str,
        parent: str | None = None,
        *,
        addresses: Iterable[str] = (),
        doc_role: str = "auto",
        style: NodeStyle | None = None,
        label: str = "",
    ) -> str:
        node_id = self._node(
            "point", text, doc_role=doc_role, style=style or NodeStyle(), label=label
        )
        self.edge(node_id, parent or self.main, "supports")
        for requirement in addresses:
            self.edge(node_id, requirement, "addresses")
        return node_id

    def evidence(
        self,
        text: str,
        *supports: str,
        basis: str = "stated",
        quote: QuoteRef | None = None,
        doc_role: str = "auto",
        producer: str = "writer",
    ) -> str:
        node_id = self._node("evidence", text, basis=basis, quote=quote, doc_role=doc_role)
        self.node(node_id).producer = producer  # type: ignore[assignment]
        for target in supports:
            self.edge(node_id, target, "supports")
        return node_id

    def requirement(
        self, text: str, *, basis: str = "stated", quote: QuoteRef | None = None
    ) -> str:
        return self._node("requirement", text, basis=basis, quote=quote)

    def gap(self, on: str, label: str, question: str) -> str:
        node_id = self._node("gap", question, label=label)
        self.edge(on, node_id, "needs")
        return node_id

    def source(self, label: str, text: str, kind: str = "notes") -> str:
        source = SourceText(
            label=label,
            kind=kind,  # type: ignore[arg-type]
            text=text,
            text_sha256=hashlib.sha256(text.encode("utf-8")).hexdigest(),
            added_by="writer",
        )
        self.graph.sources.append(source)
        return source.id

    def build(self) -> WritingGraph:
        renumber_positions(self.graph)
        assign_threads(self.graph)
        return self.graph


E1_TEXTS = [
    "We should move the Atlas cutover from 14 January to 28 January.",
    "The billing data is not ready for a 14 January cutover. In the 4 December test run, 11 of 38 "
    "merchant accounts still failed reconciliation. The vendor's ledger fix ships on 9 January.",
    "Cutting over on the original date would cost more than waiting [missing: cost of delay]. "
    "The last manual reconciliation took finance 6 working days.",
    "Customers will not notice the delay.",
    "Please approve the 28 January date [missing: deadline].",
]


def e1_like():
    b = GraphBuilder(
        main="We should move the Atlas cutover from 14 January to 28 January.",
        ask="Please approve the 28 January date.",
        greeting="Hi Dana,",
        sign_off="Thanks,\nSam",
    )
    a = b.point("The billing data is not ready for a 14 January cutover.")
    b.evidence(
        "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation.", a
    )
    b.evidence("The vendor's ledger fix ships on 9 January.", a)
    pb = b.point("Cutting over on the original date would cost more than waiting.")
    b.gap(pb, "cost of delay", "What would two more weeks cost?")
    b.evidence("The last manual reconciliation took finance 6 working days.", pb)
    c = b.point("Customers will not notice the delay")
    b.gap(b.ask, "deadline", "By when do you need an answer?")
    return b, a, pb, c
