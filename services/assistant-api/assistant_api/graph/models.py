from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator

from assistant_api.primitives import Emphasis, TextSelector, new_id, now_iso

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


# Change sets (2.10). Field limits are pydantic constraints; node text (600) and source text
# (20,000) are checked by the operations so they fail with the codes of 2.2.


class QuoteIn(_Strict):
    source: str  # source id, or a ref made earlier in the same set
    exact: str = Field(min_length=1)
    prefix: str = ""
    suffix: str = ""


class AddSource(_Strict):
    op: Literal["add_source"]
    ref: str | None = None
    label: str = Field(max_length=60)
    kind: SourceKind
    text: str


class AddPoint(_Strict):
    op: Literal["add_point"]
    ref: str | None = None
    text: str = Field(min_length=1)
    parent: str
    after: str | None = None
    addresses: list[str] = Field(default_factory=list)
    doc_role: DocRole = "auto"
    style: NodeStyle | None = None
    label: str = Field(default="", max_length=40)


class AddEvidence(_Strict):
    op: Literal["add_evidence"]
    ref: str | None = None
    text: str = Field(min_length=1)
    supports: list[str] = Field(min_length=1)
    quote: QuoteIn | None = None
    after: str | None = None
    doc_role: DocRole = "auto"


class AddRequirement(_Strict):
    op: Literal["add_requirement"]
    ref: str | None = None
    text: str = Field(min_length=1)
    quote: QuoteIn | None = None


class AddGap(_Strict):
    op: Literal["add_gap"]
    ref: str | None = None
    on: str
    label: str = Field(min_length=1, max_length=40)
    question: str = Field(min_length=1)


class Edit(_Strict):
    op: Literal["edit"]
    id: str
    text: str | None = Field(default=None, min_length=1)
    label: str | None = Field(default=None, max_length=40)
    doc_role: DocRole | None = None
    quote: QuoteIn | None = None
    clear_quote: bool = False


class SetStyle(_Strict):
    op: Literal["set_style"]
    id: str | None = None
    style: dict[str, Any]


class Move(_Strict):
    op: Literal["move"]
    id: str
    to: str | None = None
    after: str | None = None
    first: bool = False


class Connect(_Strict):
    op: Literal["connect"]
    source: str
    target: str
    relation: Relation


class Disconnect(_Strict):
    op: Literal["disconnect"]
    source: str
    target: str
    relation: Relation


class FillGap(_Strict):
    op: Literal["fill_gap"]
    id: str
    text: str = Field(min_length=1)
    quote: QuoteIn | None = None


class Confirm(_Strict):
    op: Literal["confirm"]
    id: str


class Remove(_Strict):
    op: Literal["remove"]
    id: str
    children: Literal["detach", "delete"] = "detach"


class SetDocument(_Strict):
    op: Literal["set_document"]
    title: str | None = Field(default=None, max_length=120)
    reader: str | None = Field(default=None, max_length=120)


Change = Annotated[
    AddSource
    | AddPoint
    | AddEvidence
    | AddRequirement
    | AddGap
    | Edit
    | SetStyle
    | Move
    | Connect
    | Disconnect
    | FillGap
    | Confirm
    | Remove
    | SetDocument,
    Field(discriminator="op"),
]

# The model's two writing tools take narrower unions than the board does (4.4, D-6): one only
# adds, the other only reshapes, and neither can say "confirm", which is the writer's alone.
AddChange = Annotated[
    AddSource | AddPoint | AddEvidence | AddRequirement | AddGap | Connect,
    Field(discriminator="op"),
]
EditChange = Annotated[
    Edit | SetStyle | Move | FillGap | Remove | Disconnect | SetDocument,
    Field(discriminator="op"),
]


class Issue(_Strict):
    """A non-fatal problem with one change: the set still went through."""

    code: str
    message: str
    node_id: str | None = None
    change: int | None = None


class ChangeResult(_Strict):
    version: int
    created: dict[str, str] = Field(default_factory=dict)
    issues: list[Issue] = Field(default_factory=list)


# The stored draft and its map (3.4). Built and read by draft.py; defined here so the session
# model can hold it without importing the pipeline (S9).

Writer = Literal["system", "plain", "openai", "host", "manual"]
ParagraphRole = Literal["greeting", "opening", "body", "closing", "sign_off"]


class DraftLink(BaseModel):
    evidence_id: str
    phrase: str
    char_start: int  # offsets into the full draft text, code points
    char_end: int


class DraftSentence(BaseModel):
    id: str  # "<paragraph id>.s<n>"
    node_id: str | None  # None for the greeting and sign-off
    selector: TextSelector  # kind="sentence", paragraph_id, sentence_id, prefix, suffix
    links: list[DraftLink] = Field(default_factory=list)
    placeholders: list[str] = Field(default_factory=list)  # gap node ids rendered here
    added: list[tuple[int, int]] = Field(default_factory=list)  # relative to the sentence
    words: int
    link_lost: bool = False


class DraftParagraph(BaseModel):
    id: str
    owner_id: str | None
    role: ParagraphRole
    thread: int | None
    fingerprint: str
    char_start: int
    char_end: int
    sentences: list[DraftSentence]
    writer: Writer
    composed_at: str


class GraphDraft(BaseModel):
    graph_version: int  # the graph version this draft was last brought up to date with
    revision_id: str  # equals WritingSession.revision_id when in sync
    text: str
    paragraphs: list[DraftParagraph]
    previous: dict[str, str] = Field(default_factory=dict)  # changed paragraphs' old text
