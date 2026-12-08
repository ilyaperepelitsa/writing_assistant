# 2. The graph model

The smallest model that serves both the decision email and the cover letter. Everything here is
plain Python and pydantic, lives in `services/assistant-api/assistant_api/graph/`, and has no
dependency on MCP, ChatGPT or the widget.

## 2.1 Words used in this plan

The same word is used in the model, in the tools, in the UI and in the tests.

| Word | Meaning | Kind in the model |
|---|---|---|
| Main point | The one thing the reader should take away. Email: the recommendation. Cover letter: the claim of fit. | `main_point` (exactly one) |
| Point | A reason for the main point. A point directly under the main point starts a **thread**. A point under another point is a child point. | `point` |
| Evidence | A fact that backs a point: a number from the notes, a line from the resume. It has the writer's wording and, when it came from pasted material, the exact quote. | `evidence` |
| Reader need | Something the reader asked for or will check. Cover letter: a requirement from the job posting. | `requirement` |
| Ask | What the writer wants the reader to do. In a cover letter this is the close. | `ask` (exactly one) |
| Gap | A detail the writer has not supplied yet, written down as a question. | `gap` |
| Thread | One top-level point and everything under it. A thread has one colour and usually becomes one paragraph. | derived |
| Socket | An empty slot shown where something expected is missing. | derived (from findings) |
| Source | Text the writer pasted or said: notes, a resume, a job posting, a chat message. Evidence quotes sources. | `SourceText` |

## 2.2 Types

File `assistant_api/graph/models.py`. Every model sets `model_config = ConfigDict(extra="forbid")`.
`new_id`, `now_iso` and `TextSelector` come from `assistant_api/primitives.py` (see 1.2.1).

```python
DocType    = Literal["email", "cover_letter"]
NodeKind   = Literal["main_point", "point", "evidence", "requirement", "ask", "gap"]
Relation   = Literal["supports", "addresses", "leads_to", "needs"]
Producer   = Literal["writer", "model", "system"]
Basis      = Literal["quoted", "stated", "unconfirmed"]
DocRole    = Literal["auto", "opening", "paragraph", "sentence", "bullet",
                     "backing", "closing", "placeholder", "omit"]
SourceKind = Literal["notes", "resume", "job_posting", "chat", "other"]
Person     = Literal["first_singular", "first_plural"]


class IntRange(BaseModel):
    min: int = Field(ge=0)
    max: int = Field(ge=0)          # validator: min <= max


class NodeStyle(BaseModel):
    note: str = Field(default="", max_length=400)   # free-form instruction for the writer
    sentences: IntRange | None = None               # see 2.7 for what this means per role
    words_per_sentence: IntRange | None = None
    support: IntRange | None = None                 # how many pieces of evidence this point should have
    emphasis: Emphasis | None = None                # from primitives.py, re-exported by models.py


class StyleBrief(BaseModel):
    brief: str = Field(default="", max_length=1200) # free-form: "direct, no hedging, British spelling"
    person: Person = "first_singular"
    target_words: IntRange                          # body words; greeting and sign-off excluded
    paragraphs_max: int = Field(ge=2, le=9)         # opening + body + closing
    sentences_per_paragraph: IntRange               # within 1..16
    words_per_sentence: IntRange                    # within 3..60
    support_per_point: IntRange                     # within 0..6
    greeting: str = Field(max_length=80)            # literal first line, e.g. "Hi Dana,"
    sign_off: str = Field(max_length=120)           # literal last lines, e.g. "Thanks,\nSam"


class SourceText(BaseModel):
    id: str = Field(default_factory=lambda: new_id("src"))
    label: str = Field(max_length=60)               # "Cutover notes", "Resume"
    kind: SourceKind
    text: str = Field(max_length=20_000)
    text_sha256: str                                # sha256 of the UTF-8 bytes of text (6.1), set by the server
    added_by: Producer
    created_at: str = Field(default_factory=now_iso)


class QuoteRef(BaseModel):
    source_id: str
    exact: str                                      # equals source.text[char_start:char_end]
    char_start: int = Field(ge=0)                   # Python string indices (code points)
    char_end: int = Field(ge=0)
    prefix: str = ""                                # up to 32 characters before, for re-finding
    suffix: str = ""
    span_sha256: str                                # canonical_sha256 of {source_id, start, end, exact}


class GraphNode(BaseModel):
    id: str
    kind: NodeKind
    text: str = Field(min_length=1, max_length=600)
    label: str = Field(default="", max_length=40)   # gap: the placeholder name; others: optional short name
    doc_role: DocRole = "auto"
    position: int = 0                               # order among siblings, dense 0..n-1
    style: NodeStyle = Field(default_factory=NodeStyle)
    quote: QuoteRef | None = None                   # evidence and requirement only
    basis: Basis | None = None                      # evidence and requirement only
    thread: int | None = None                       # 1..5, top-level points only, set by the server
    producer: Producer                              # who last wrote the text
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class GraphEdge(BaseModel):
    id: str = Field(default_factory=lambda: new_id("e"))
    source: str
    target: str
    relation: Relation
    producer: Producer


class WritingGraph(BaseModel):
    schema_version: Literal[1] = 1
    doc_type: DocType
    version: int = Field(default=1, ge=1)           # +1 per accepted change set
    title: str = Field(max_length=120)              # email subject or letter heading
    reader: str = Field(default="", max_length=120) # "Dana Okafor, VP Operations"
    style: StyleBrief
    sources: list[SourceText] = Field(default_factory=list)
    nodes: list[GraphNode] = Field(default_factory=list)
    edges: list[GraphEdge] = Field(default_factory=list)
```

Node ids use `new_id` with a prefix per kind: `mp`, `pt`, `ev`, `rq`, `ask`, `gap`. A gap that is
filled keeps its id (it becomes evidence), so ids are identifiers, not type tags.

Limits, enforced by `validate_graph` and by field constraints:

| Limit | Value | Error code |
|---|---|---|
| Nodes per graph | 60 | `too_many_nodes` |
| Sources per graph | 8 | `too_many_sources` |
| Characters per source | 20,000 | `source_too_long` |
| Characters per node text | 600 | `text_too_long` |
| Top-level points | 5 | `too_many_threads` |
| Operations per change set (edits; creation is one set of any length, 3.1) | 20 | `too_many_changes` |

Five top-level points is a product decision, not a technical one: a short email or one-page letter
with six reasons is a list, and five is also the number of thread colours that stay distinguishable
(decision D-7).

## 2.3 Relations

Four relations. Direction is always "from the thing that helps to the thing it helps", except
`needs`, which points from a node to what it lacks.

| Relation | From | To | Meaning | Cardinality |
|---|---|---|---|---|
| `supports` | `point` | `main_point` | A reason. Starts a thread. | a point has at most one parent |
| `supports` | `point` | `point` | A child point. | parent must be top-level (depth 2 at most) |
| `supports` | `evidence` | `point`, `main_point`, `ask` | A fact that backs it. Under the ask it is a detail of the ask (a deadline, a place). | evidence may support several nodes; the first edge is its **home** |
| `addresses` | `point` | `requirement` | This point answers that reader need. | many to many |
| `leads_to` | `main_point` | `ask` | The argument arrives at the ask. | exactly one, created by the server |
| `needs` | `main_point`, `point`, `ask` | `gap` | A missing detail. | a gap has exactly one owner |

Any other combination is rejected with `relation_not_allowed`.

Two notions follow from the edges and are used everywhere else:

- **Parent** of a node: for a point, the target of its `supports` edge; for evidence, the target of
  its first `supports` edge (its home); for a gap, the source of its `needs` edge.
- **Placed**: a node is placed when following parents reaches the main point or the ask. A node
  that is not placed is kept in the graph, shown in an "Unconnected" tray, and never written.

## 2.4 Structural rules

`assistant_api/graph/rules.py::validate_graph(graph) -> list[(code, message, node_id)]` returns
every violation and never raises for a rule failure (07 S2). `check_graph(graph)` raises
`GraphError(code, message, node_id=None)` for the first one. They run after every change set,
before anything is saved, and on every load (a stored graph that fails validation is reported, not
repaired).

| Rule | Code |
|---|---|
| Node ids unique; edge ids unique; source ids unique | `duplicate_id` |
| A node id starts with its kind's prefix (2.2); evidence may also keep a `gap_` id | `bad_id` |
| Every edge endpoint exists | `unknown_node` |
| At most one edge per `(source, target, relation)` | `duplicate_edge` |
| Relation allowed for the two kinds (table 2.3) | `relation_not_allowed` |
| Exactly one `main_point`, exactly one `ask`, exactly one `leads_to` edge between them | `required_node` |
| A point has at most one `supports` edge | `second_parent` |
| `supports` among points has no cycle | `cycle` |
| A point may not sit under a child point | `too_deep` |
| A gap has exactly one incoming `needs` edge | `gap_owner` |
| `doc_role` is allowed for the node's kind and place (table 2.5) | `role_not_allowed` |
| Style ranges are inside their bounds and `min <= max` | `style_out_of_bounds` |
| A stored `QuoteRef` still matches its source at its offsets | `quote_invalid` |
| `thread` set on top-level points only, values 1..5, no value used twice | `thread_invalid` |
| Limits of 2.2 | see 2.2 |

The main point and the ask cannot be removed (`cannot_remove_required`). Their text can be edited.

`quote_invalid` cannot happen through the tools, because sources are append-only. It exists so
that a hand-edited or damaged store fails closed instead of showing a quote that is not in the
source. Test pattern: "tampered payload fails closed".

## 2.5 What each node becomes in the document

Every node says what it will be. The writer sees this as a label on the node and can change it.
`doc_role = "auto"` means "use the default for this kind and place".

| Kind and place | Default | Allowed | Label shown ("becomes") |
|---|---|---|---|
| Main point | `opening` | `opening` | "Opening paragraph" |
| Top-level point | `paragraph` | `paragraph`, `sentence`, `omit` | "Paragraph 2 of 4"; as `sentence`: "One sentence in the opening" |
| Child point | `sentence` | `sentence`, `bullet`, `paragraph`, `omit` | "One sentence in paragraph 2"; as `paragraph`: "Paragraph 3 of 5" |
| Evidence | `sentence` | `sentence`, `bullet`, `backing`, `omit` | "One sentence in paragraph 2"; "Bullet in paragraph 2"; "Backs paragraph 2, not written out" |
| Requirement | `backing` | `backing` | "Answered in paragraph 3" or "Not answered yet" |
| Ask | `closing` | `closing` | "Closing paragraph" |
| Gap | `placeholder` | `placeholder` | "Placeholder in paragraph 2" |
| Any node with `omit` | | | "Not in this draft" |
| Any node that is not placed | | | "Not connected, so not written" |
| Evidence with basis `unconfirmed` | | | "Waiting for you to confirm" |

Paragraph numbers in these labels count body paragraphs only: opening, each thread paragraph,
closing. The greeting and the sign-off are fixed lines, not paragraphs of the argument.

Meaning of the roles:

- `paragraph`: the node owns a paragraph. Its text is the lead of that paragraph. Its children are
  written inside it, in `position` order.
- `sentence`: written as its own sentence (or a few, see 2.7) inside its parent's paragraph.
- `bullet`: written as one list item inside its parent's paragraph. A paragraph that has bullets is
  laid out as lead sentences followed by the list.
- `backing`: counts as support and is given to the writer as material, but gets no sentence of its
  own. Use it for a fact that the point already states.
- `omit`: kept in the graph, not written, not counted.
- `placeholder`: written as the literal token `[missing: <label>]` inside its owner's sentence.

A child point with role `paragraph` becomes its own paragraph directly after its parent's, in the
same thread colour. That is the only way a thread spans two paragraphs.

## 2.6 Evidence, quotes and what "backed" means

File `assistant_api/graph/evidence.py`.

Evidence has two texts. `text` is how the writer states the fact ("I rebuilt the nightly routing
pipeline in Spark and cut its runtime from 6 hours to 50 minutes."). `quote.exact` is the source's
own words ("runtime fell from 6 hours to 50 minutes"). The draft is written from `text`; the quote
is the receipt.

### Finding a quote

```python
def locate_quote(text: str, exact: str, prefix: str = "", suffix: str = "",
                 *, flexible_whitespace: bool = False) -> tuple[int, int]:
    """Return (start, end) of the one place `exact` occurs. Raise QuoteError("quote_not_found")
    on zero matches and QuoteError("quote_ambiguous") on two or more that prefix/suffix cannot
    tell apart. Never returns the first of several matches."""
```

1. Find every occurrence of `exact`. With `flexible_whitespace=True` the words of `exact` are
   joined by `\s+`, so a quote copied across a line break still matches; the stored `exact` is
   then the source's own substring, not the caller's.
2. One occurrence: done. Zero: `quote_not_found`.
3. Several: keep those where the source text before the match ends with `prefix` and the text after
   starts with `suffix` (empty strings match anything). One left: done. Otherwise `quote_ambiguous`.

`verify_quote_ref(source, ref)` re-checks a stored reference: the source hash matches, the slice at
the offsets equals `exact`, and `span_sha256` matches. `resolve_locator("chars:73-125", source)`
turns the display form back into text; the display form is what tests and the trace tool print.

### Basis

Every evidence node, and every requirement, carries a `basis`:

| Basis | How a node gets it | Counts as support | Written into the draft |
|---|---|---|---|
| `quoted` | A quote was supplied and matched exactly once in a stored source. | yes | yes |
| `stated` | The writer typed it on the board, or pressed "Confirm" on the board. | yes | yes |
| `unconfirmed` | It arrived through a model tool with no quote, or with a quote that did not match. | no | no |

Rules for changes:

- A quote that fails to match does **not** fail the change set. The node is stored as
  `unconfirmed` with `quote = None`, and the call returns an issue (`quote_not_found` or
  `quote_ambiguous`) naming the node. A structural error (2.4) does fail the whole set.
- Editing the text of `quoted` evidence keeps the quote and the basis. The quote still proves the
  source words exist.
- Editing the text of `stated` evidence through a model tool sets it back to `unconfirmed`.
  Through the board it stays `stated`.
- `unconfirmed` becomes `stated` only through the board's "Confirm" action, and becomes `quoted`
  when a matching quote is attached.
- When the writer answers something in chat, the model adds that message as a source of kind
  `chat`, word for word, and quotes it. That is how a chat answer becomes `quoted` without a click.

### What the server does and does not claim

- It proves that quoted words are present in a stored source, at the stated place, exactly once.
- It counts how many confirmed pieces of evidence are connected to each point.
- It does **not** judge whether the evidence actually supports the point. That stays with the
  writer. The UI says "2 pieces of support", never "well supported".
- It cannot know whether a source really is the writer's material. The board has a Sources drawer
  that shows every stored source in full, so the writer can see what the quotes point into.

One cheap extra check: for `quoted` evidence, every number in `text` should occur somewhere in the
quoted source. A number that does not is reported as the hint `number_not_in_source`. It is a hint
because a derived number ("seven years", from 2019 to 2026) can be legitimate.

## 2.7 Gaps

A gap is a node with `kind="gap"`. `label` is the short name used in the placeholder
("deadline"), `text` is the question shown to the writer ("By when do you need an answer?").

- In the draft a gap appears as `[missing: deadline]` inside the sentence of its owner.
- `fill_gap(id, text, quote=None)` turns the node into evidence with the same id: `kind` becomes
  `evidence`, `text` becomes the answer, `label` is kept, the `needs` edge is replaced by a
  `supports` edge to the former owner. Basis follows the rules of 2.6.
- A gap is how the model is told to behave when it lacks a fact: declare it, do not invent it.

Each document type has a small profile in `graph/profiles.py`:

| | `email` | `cover_letter` |
|---|---|---|
| Label for the ask | "Ask" | "Close" |
| Label for requirements lane | "Reader needs" | "Role requirements" |
| Expected on the ask | A deadline. If the graph is created with no deadline detail on the ask, the server adds a gap with `producer="system"`, label "deadline", question "By when do you need an answer?". The writer may remove it. | nothing |
| Default `target_words` | 60 to 160 | 220 to 340 |
| Default `paragraphs_max` | 6 | 6 |
| Default `sentences_per_paragraph` | 1 to 4 | 2 to 5 |
| Default `words_per_sentence` | 6 to 24 | 8 to 26 |
| Default `support_per_point` | 1 to 3 | 1 to 3 |
| Default greeting, sign-off | "Hello,", "Thanks," | "Dear Hiring Manager,", "Sincerely," |

## 2.8 Style: document level and node level

The writer controls style in three ways, all optional:

1. Free-form text. `StyleBrief.brief` for the whole document ("direct, no hedging, short words")
   and `NodeStyle.note` on any node ("lead with the number", "one line only").
2. Numbers. Ranges for words in the document, sentences per paragraph, words per sentence, and
   pieces of support per point. Each can be overridden on a node.
3. Role. What the node becomes (2.5).

Resolution, in `graph/outline.py::resolve_style(graph, node_id)`:

| Setting | Order of lookup |
|---|---|
| `words_per_sentence` | node, then its parent chain, then document |
| `support` | node, then document `support_per_point` (not inherited from a parent point) |
| `emphasis` | node, then parent chain, then `"medium"` |
| `sentences` | see below |
| notes | all of them, outermost first: document `brief`, each ancestor's `note`, the node's `note` |

`NodeStyle.sentences` means different things by role, and the UI words it accordingly:

- On a node that owns a paragraph (`opening`, `paragraph`, `closing`): the length of the whole
  paragraph. Default: document `sentences_per_paragraph`. UI label: "Paragraph length".
- On a node written inside a paragraph (`sentence`, `bullet`): how many sentences that node gets.
  Default 1 to 1. UI label: "Sentences for this".

The lead of a paragraph gets what is left: at least 1, at most
`paragraph.max - sum(min of the other written units)`.

Bounds are those of the existing `ParagraphPlan`: sentences per paragraph 1 to 16, words per
sentence 3 to 60. A value outside them is rejected with `style_out_of_bounds`.

## 2.9 Findings

File `assistant_api/graph/findings.py`. Findings are computed from the graph (and the draft, when
there is one) every time they are needed. They are never stored, so they cannot go stale.

`mark_reachability(graph) -> dict[node_id, Reach]` computes two flags per node by fixed-point
propagation along `supports` (child to parent) and `needs`:

- `evidence_reachable`: at least one confirmed evidence node (`quoted` or `stated`, not `omit`) is
  in the node's subtree.
- `basis_reachable`: the subtree contains confirmed evidence, **or** a gap, **or** unconfirmed
  evidence. That is: the writer has at least said what is missing.

Status of a point:

| Status | Condition | Shown as |
|---|---|---|
| `backed` | `evidence_reachable` | filled support marks |
| `open` | `basis_reachable` and not `evidence_reachable` | "Waiting on you" with sockets |
| `bare` | neither | "Nothing backs this yet" |
| `parked` | role `omit` | "Not in this draft" |
| `unplaced` | not placed | "Not connected" |

Status of a requirement: `answered` (a placed, backed point addresses it), `claimed` (a point
addresses it but that point is `open` or `bare`), `unanswered`.

```python
class Finding(BaseModel):
    code: FindingCode
    severity: Literal["problem", "open", "hint"]
    node_id: str | None = None
    paragraph_id: str | None = None
    sentence_id: str | None = None
    message: str            # one sentence, in the writer's words
    action: str | None = None   # the name of the button that fixes it, e.g. "Add support"
```

| Code | Severity | On | Message |
|---|---|---|---|
| `no_support` | problem | point with status `bare` | "Nothing backs this yet." |
| `requirement_unaddressed` | problem | requirement `unanswered` | "No point answers this yet." |
| `quote_invalid` | problem | evidence | "This quote no longer matches its source." |
| `open_gap` | open | gap | "Missing: {label}. {question}" |
| `unconfirmed_evidence` | open | evidence | "ChatGPT suggested this. Confirm it or remove it." |
| `support_below_target` | hint | point | "{n} of {min} to {max} pieces of support." |
| `support_above_target` | hint | point | "{n} pieces of support; the style asks for at most {max}." |
| `number_not_in_source` | hint | evidence | "{number} is not in {source label}." |
| `unplaced` | hint | any node | "Not connected, so not written." |
| `over_budget` | hint | paragraph | "{n} things to say and room for {max} sentences." |
| `too_many_paragraphs` | hint | graph | "{n} paragraphs; the style asks for at most {max}." |
| `length_under`, `length_over` | hint | draft | "{words} words; the style asks for {min} to {max}." |
| `sentence_out_of_range` | hint | draft sentence | "{words} words; the style asks for {min} to {max}." |
| `link_lost` | hint | draft sentence | "This sentence was edited outside the graph and can no longer be traced." |

A point reported as `no_support` is not also reported as `support_below_target`. In
`number_not_in_source`, numbers are compared as whole tokens, so "4" is not found inside "14".

The last five rows come from the outline and the stored draft, through
`compute_findings(graph, draft=None)`. `over_budget`: n is the paragraph's written units (lead,
sentences, bullets) and max its resolved `sentences.max`; the finding carries the owner as
`node_id` and the paragraph id. `too_many_paragraphs` counts the body paragraphs (opening,
threads, closing; the greeting and sign-off are not paragraphs here). The draft rows need the
draft: words are the body words of the stored text, a sentence's range is its outline unit's
resolved `words_per_sentence`, and `link_lost` and `sentence_out_of_range` carry the paragraph
and sentence ids.

The support counts behind both support hints are the support ring's numbers (5.x). `have` counts
the point's direct confirmed evidence plus its child points that have confirmed evidence below
them. `open` counts its gaps, its unconfirmed suggestions and its child points that are only
open. Parked (`omit`) children count for nothing. The target is the point's own `style.support`,
else the document's `support_per_point`. `support_below_target` fires when
`have + open < min`, that is, when the ring would draw an empty slot: an open item is already its
own finding. It reports `{n}` = `have`. `support_above_target` fires when `have > max`.

Two design choices to notice:

- An unsupported point is still written into the draft, and flagged. The writer sees the claim in
  context with its warning. Holding it out would hide the problem (decision D-11).
- Severity `problem` is the only level drawn in the danger colour. `open` items are things the
  writer already knows about. `hint` items are style.

`summarise(findings)` returns counts per severity, counts per code and the first three messages;
the inline card and the model-facing text use it.

## 2.10 Changes and versions

File `assistant_api/graph/ops.py`.

```python
def apply_changes(graph: WritingGraph, changes: list[Change | dict], *, expected_version: int,
                  channel: Literal["model", "board"]) -> tuple[WritingGraph, ChangeResult]
```

The input graph is never modified; the new graph is returned beside the result (the service stores
it).

- `expected_version` must equal `graph.version`; otherwise `GraphError("version_conflict",
  "expected 3, current 5")`. Nothing is applied. More than 20 changes is `too_many_changes`.
- Changes are applied to a copy, in order. After each change positions are renumbered, threads
  assigned and `check_graph` runs, so the failing change is known. Any `GraphError` discards the
  copy; the error's `index` names the failing change.
- A payload that does not parse fails with `invalid_change` (`style_out_of_bounds` for a style
  field, `text_too_long` for an over-long title, reader or label). `disconnect` of an edge that is
  not there is `unknown_edge`; `after` naming a node that is not a sibling is `not_a_sibling`.
- On success `version` becomes `version + 1` (one step per set, however many changes it holds),
  sibling positions are renumbered 0..n-1, threads are assigned, and `updated_at` is set.
- `channel` decides `producer` (`model` or `writer`) and the basis rules of 2.6.

```python
class ChangeResult(BaseModel):
    version: int
    created: dict[str, str]         # caller's ref -> new node or source id
    issues: list[Issue]             # non-fatal: quote_not_found, quote_ambiguous

class Issue(BaseModel):
    code: str
    message: str
    node_id: str | None             # the node whose quote failed
    change: int | None              # index of the change in the set
```

Changes are a discriminated union on `op`. `ref` is a caller-chosen name for something created in
the same set, so later changes in the set can point at it. Wherever an id is expected, a ref from
the same set is accepted.

| `op` | Fields | Effect |
|---|---|---|
| `add_source` | `ref?`, `label`, `kind`, `text` | Append a source. |
| `add_point` | `ref?`, `text`, `parent` (main point id or a top-level point id), `after?`, `addresses?: [requirement ids]`, `doc_role?`, `style?`, `label?` | New point with its `supports` edge and any `addresses` edges. |
| `add_evidence` | `ref?`, `text`, `supports: [ids]` (first is the home), `quote?: {source, exact, prefix?, suffix?}`, `after?`, `doc_role?` | New evidence. Basis per 2.6. |
| `add_requirement` | `ref?`, `text`, `quote?` | New reader need. |
| `add_gap` | `ref?`, `on` (owner id), `label`, `question` | New gap with its `needs` edge. |
| `edit` | `id`, any of `text`, `label`, `doc_role`, `quote`, `clear_quote` | Change a node in place. |
| `set_style` | `id` (omit for the document), `style` (a `NodeStyle`, or a partial `StyleBrief` for the document) | Replace the node's style, or patch the document's. |
| `move` | `id`, `to?` (new parent id), `after?` (sibling id), `first?: bool` | Reorder among siblings; with `to`, reconnect: the node's home edge is replaced by one to the new parent. |
| `connect` | `source`, `target`, `relation` | Add an edge that is not a home edge: a second `supports` for evidence, an `addresses`. |
| `disconnect` | `source`, `target`, `relation` | Remove an edge. Removing a home edge leaves the node unplaced. |
| `fill_gap` | `id`, `text`, `quote?` | Gap becomes evidence (2.7). |
| `confirm` | `id` | `unconfirmed` becomes `stated`. Accepted on the `board` channel only; on the `model` channel it raises `not_allowed_here`. |
| `remove` | `id`, `children: "detach" \| "delete"` (default `detach`) | Remove a node and its edges. `detach` leaves its children unplaced; `delete` removes the subtree. |
| `set_document` | any of `title`, `reader` | Change document fields. `doc_type` is fixed at creation. |

Thread assignment, `graph/outline.py::assign_threads(graph)`: when a point becomes top-level it
takes the lowest free number from 1 to 5 and keeps it while it stays top-level, whatever its
position. When it is removed or moved under another point the number is freed. Everything under a
point shows its top-level ancestor's thread; that is derived, not stored.

## 2.11 The two examples as graphs

Decision email. The text of every node is in [06-demos-and-verification.md](06-demos-and-verification.md).

```text
main point  We should move the Atlas cutover from 14 January to 28 January.
 |
 |-- point A   The billing data is not ready for a 14 January cutover.        thread 1  backed
 |     |-- evidence A1  quoted, notes chars:73-125
 |     `-- evidence A2  quoted, notes chars:141-174
 |-- point B   Cutting over on the original date would cost more than waiting. thread 2  backed
 |     |-- evidence B1  quoted, notes chars:295-329
 |     `-- gap "cost of delay"      What would two more weeks cost?
 |-- point C   Customers will not notice the delay.                           thread 3  bare
 |
 `-- leads to --> ask   Please approve the 28 January date.
                    `-- gap "deadline"   By when do you need an answer?   (added by the server)
```

Cover letter. Requirements sit beside the tree and are tied in with `addresses`.

```text
requirement R1  5+ years building production data pipelines.        quoted, posting chars:199-242
requirement R2  Hands-on experience with Spark and Airflow.         quoted, posting chars:246-288
requirement R3  Experience leading a small team or mentoring.       quoted, posting chars:292-346

main point  I am a strong fit for the Senior Data Engineer role at Halden Energy.
 |-- gap "why Halden"    Why this company?
 |-- point A   I have spent seven years building production data pipelines.   addresses R1   backed
 |     `-- evidence A1  quoted, resume chars:10-59
 |-- point B   I have used Spark and Airflow on the pipelines I own.          addresses R2   backed
 |     |-- evidence B1  quoted, resume chars:109-148
 |     |-- evidence B2  quoted, resume chars:152-197
 |     |-- evidence B3  quoted, resume chars:201-260     (about mentoring: misplaced)
 |     `-- evidence B4  unconfirmed  "I led a team of 6 engineers."   (no quote; not written)
 `-- leads to --> ask   I would welcome a conversation about how I can help your forecasting team.

R3 has no point: requirement_unaddressed.
```

The two documents use the same six kinds and four relations. The email uses no requirements; the
cover letter uses them heavily. Nothing else differs in the model; the differences are in the
profile (2.7) and in the wording the writer produces.

## 2.12 What the model deliberately leaves out

| Left out | Why | Where it would go later |
|---|---|---|
| Counterpoints and objections as a node kind | Neither example needs them. A point can carry "address the objection that..." as a note. | A fifth relation, `answers`. |
| Evidence strength or scoring | The server does not judge meaning (2.6). | A reviewer pass by a model, kept as findings with their own severity. |
| Editing or deleting a source | Append-only keeps every stored quote valid. | Source revisions with re-anchoring, as the reading-edition donor does. |
| Undo history | Was left out here; now added. | Part 8 (8.4) keeps a full version history with compare and forward-only restore. |
| More than two levels of points | A short document has no room for a third level. | Raise the depth rule; the outline already recurses. |
| Several documents from one graph | One graph, one draft. | A graph could feed an email and a slide. |
