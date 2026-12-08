from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from assistant_api.primitives import Emphasis, new_id, now_iso

DocType = Literal["email", "cover_letter"]
NodeKind = Literal["main_point", "point", "evidence", "requirement", "ask", "gap"]
Relation = Literal["supports", "addresses", "leads_to", "needs"]
Producer = Literal["writer", "model", "system"]
Basis = Literal["quoted", "stated", "unconfirmed"]
DocRole = Literal[
    "auto",
    "opening",
    "paragraph",
    "sentence",
    "bullet",
    "backing",
    "closing",
    "placeholder",
    "omit",
]
SourceKind = Literal["notes", "resume", "job_posting", "chat", "other"]
Person = Literal["first_singular", "first_plural"]

MAX_NODES = 60
MAX_SOURCES = 8
MAX_SOURCE_CHARS = 20_000
MAX_NODE_TEXT = 600
MAX_THREADS = 5
MAX_CHANGES = 20


class _Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class IntRange(_Strict):
    min: int = Field(ge=0)
    max: int = Field(ge=0)

    @model_validator(mode="after")
    def _ordered(self) -> IntRange:
        if self.min > self.max:
            raise ValueError(f"min {self.min} is above max {self.max}")
        return self


class NodeStyle(_Strict):
    note: str = Field(default="", max_length=400)
    sentences: IntRange | None = None
    words_per_sentence: IntRange | None = None
    support: IntRange | None = None
    emphasis: Emphasis | None = None


class StyleBrief(_Strict):
    brief: str = Field(default="", max_length=1200)
    person: Person = "first_singular"
    target_words: IntRange
    paragraphs_max: int = Field(ge=2, le=9)
    sentences_per_paragraph: IntRange
    words_per_sentence: IntRange
    support_per_point: IntRange
    greeting: str = Field(max_length=80)
    sign_off: str = Field(max_length=120)


class SourceText(_Strict):
    id: str = Field(default_factory=lambda: new_id("src"))
    label: str = Field(max_length=60)
    kind: SourceKind
    text: str = Field(max_length=MAX_SOURCE_CHARS)
    text_sha256: str
    added_by: Producer
    created_at: str = Field(default_factory=now_iso)


class QuoteRef(_Strict):
    source_id: str
    exact: str
    char_start: int = Field(ge=0)
    char_end: int = Field(ge=0)
    prefix: str = ""
    suffix: str = ""
    span_sha256: str


class GraphNode(_Strict):
    id: str
    kind: NodeKind
    text: str = Field(min_length=1, max_length=MAX_NODE_TEXT)
    label: str = Field(default="", max_length=40)
    doc_role: DocRole = "auto"
    position: int = 0
    style: NodeStyle = Field(default_factory=NodeStyle)
    quote: QuoteRef | None = None
    basis: Basis | None = None
    thread: int | None = None
    producer: Producer
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class GraphEdge(_Strict):
    id: str = Field(default_factory=lambda: new_id("e"))
    source: str
    target: str
    relation: Relation
    producer: Producer


class WritingGraph(_Strict):
    schema_version: Literal[1] = 1
    doc_type: DocType
    version: int = Field(default=1, ge=1)
    title: str = Field(max_length=120)
    reader: str = Field(default="", max_length=120)
    style: StyleBrief
    sources: list[SourceText] = Field(default_factory=list)
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
