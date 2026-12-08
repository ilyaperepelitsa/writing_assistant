# 3. From notes to draft, and back

How rough notes become a graph, how the graph becomes an outline and then a draft, what a graph
edit does to the draft, and how the writer traces a sentence to its support.

```text
 notes, resume, posting          the writer edits            the writer reads
        |                              |                            ^
        v                              v                            |
  [ sources ] --quotes--> [ graph ] --project--> [ outline ] --compose--> [ draft ]
                              ^                       |                      |
                              |                  fingerprints           sentence map
                              `------- findings <-----+----------------------'
```

Four stored things (sources, graph, draft text, sentence map) and two derived things (outline,
findings). Derived things are recomputed on every read.

## 3.1 Notes to graph

There are three ways a graph comes into being. All three produce the same payload and go through
the same function, `await graph/service.py::create_graph(payload, channel, *, store, composer)
-> GraphResult` (4.4); the session it saves is read back through `load_board` or `store.get`.

| Way | Who builds the payload | Used for |
|---|---|---|
| In ChatGPT | The model reads the writer's pasted material and calls `create_writing_graph`. | The product |
| From a fixture | A JSON file with the same shape | Tests, the dev page, the demos |
| From the board | The writer adds nodes one at a time into an empty graph | Starting from nothing |

A line-prefixed notes parser ("claim:", "because:") was considered and left out. It would be a
second, worse way to do what the model already does, and nobody types notes that way (decision
D-14).

The create payload is a tree, because that is how a person and a model both think about it:

```python
class CreatePayload(BaseModel):
    doc_type: DocType
    title: str
    reader: str = ""
    sources: list[SourceIn] = []            # {ref, label, kind, text}
    requirements: list[RequirementIn] = []  # {ref, text, quote?}
    main_point: str
    main_point_gaps: list[GapIn] = []       # {ref?, label, question}
    points: list[PointIn] = []              # see below
    ask: AskIn                              # {text, details: [EvidenceIn], gaps: [GapIn]}
    style: StylePatch | None = None         # any subset of StyleBrief
    greeting: str | None = None
    sign_off: str | None = None

class PointIn(BaseModel):
    ref: str | None = None
    text: str
    addresses: list[str] = []               # requirement refs
    evidence: list[EvidenceIn] = []         # {ref?, text, quote?: {source, exact, prefix?, suffix?}}
    gaps: list[GapIn] = []
    points: list[PointIn] = []              # child points, one level
    note: str = ""
    doc_role: DocRole = "auto"
```

`create_graph` turns the tree into a list of changes (`add_source`, `add_requirement`,
`add_point`, ...) and runs them through `apply_changes` on a new graph that holds only the main
point, the ask and the `leads_to` edge. So creation is checked by exactly the same rules as
editing. Then the profile runs (the email profile adds the "deadline" gap when the ask has no
detail and no gap). Last, the first draft is written with `PlainComposer` (3.3), and the session
is saved. However many changes built it, a new graph is stored as version 1, and it always
has a draft that is in step with it.
Creation is one set however long: it is not bound by the 20-change limit of 2.3, which is for
edits (`apply_changes(..., limit=None)`). The payload models are strict about unknown fields,
as the tool arguments are (4.4).

What the model is told to do when building the payload (the full text is the skill, in part 4):

1. Paste the writer's material into `sources` unchanged. Do not summarise it.
2. For every fact, quote the exact words from a source. If no source says it, leave the quote out.
3. If something needed is missing, add a gap with a question. Do not make it up.
4. Keep to five points or fewer.

What the server does with a payload that breaks those rules: a missing quote makes the evidence
`unconfirmed`; a wrong quote does the same and returns an issue; a sixth top-level point fails
the call with `too_many_threads`.

## 3.2 Graph to outline

File `assistant_api/graph/outline.py`. The outline is the answer to "what will this document
contain, in what order, at what length", before any sentence is written.

```python
class OutlineUnit(BaseModel):
    node_id: str
    kind: NodeKind
    role: Literal["lead", "sentence", "bullet", "backing", "placeholder"]
    text: str                       # the node's text
    quotes: list[str]               # exact quotes of this node (evidence) or of the evidence it owns
    evidence_ids: list[str]         # evidence that may be linked from this unit's sentences: itself
                                    # (evidence), or every confirmed piece it owns, written or backing
    addresses: list[str]            # requirement texts this unit answers
    gap_labels: list[str]           # placeholders that must appear in this unit's sentence
    gap_ids: list[str]              # the gap node ids, same order (DraftSentence.placeholders)
    sentences: IntRange
    words_per_sentence: IntRange
    note: str

class OutlineParagraph(BaseModel):
    id: str                         # "p_<owner node id>", or "p_greeting", "p_signoff"
    owner_id: str | None
    role: Literal["greeting", "opening", "body", "closing", "sign_off"]
    thread: int | None
    becomes: str                    # "Paragraph 2 of 4"
    units: list[OutlineUnit]        # written order; lead first
    sentences: IntRange
    words_per_sentence: IntRange
    notes: list[str]                # document brief first, then ancestors, then the owner's note
    planned_words: int
    fingerprint: str
    emphasis: Emphasis = "medium"   # the owner's resolved emphasis, for outline_to_content_plan
    literal: str | None = None      # the greeting or sign-off text; None for the other paragraphs

class Outline(BaseModel):
    paragraphs: list[OutlineParagraph]
    planned_words: int
    unplaced: list[str]             # node ids
    parked: list[str]               # node ids with role omit
```

`build_outline(graph) -> Outline`:

1. `p_greeting`: the literal `style.greeting`. No units.
2. Opening, owner = main point. Units: the main point as lead; then, in `position` order, its
   children that are written inside the opening: top-level points whose role is `sentence`,
   evidence that supports the main point directly, and the main point's gaps as placeholders on
   the lead.
3. One body paragraph per top-level point whose role resolves to `paragraph`, in `position` order.
   Units: the point as lead; then its children in `position` order. Evidence becomes a `sentence`,
   `bullet` or `backing` unit. A child point becomes a `sentence` or `bullet` unit, followed
   directly by its own evidence. Gaps become placeholders on their owner's unit. A child point with
   role `paragraph` is taken out and given its own paragraph directly after this one.
4. Closing, owner = ask. Units: the ask as lead; evidence that supports the ask; the ask's gaps.
5. `p_signoff`: the literal `style.sign_off`.

Left out of every paragraph: nodes with role `omit`, evidence with basis `unconfirmed`, and
unplaced nodes. Evidence whose home is elsewhere appears as `backing` material in the other
paragraphs it supports, so the writer of that paragraph may refer to it.

Paragraph ids come from the owner's node id, so they survive reordering, renaming and every edit
that does not remove the owner.

`planned_words` for a paragraph is the word count of the text the plain writer would produce for
it from the graph as it stands: each written unit's own text, with its placeholders. One small
function, `outline.py::plain_sentence(unit) -> str`, turns a unit into that sentence;
`PlainComposer` (3.3) and `planned_words` both call it, so the two cannot drift apart. For the
outline it is the sum over paragraphs. It answers "where will the length land if I update now?":
exact for the plain writer, a forecast for a model writer. It feeds the length bar's "planned"
tick, nothing more, and it raises no finding.

`becomes` labels (2.5) are produced here by `describe_roles(graph, outline) -> dict[node_id, str]`,
because they need paragraph numbers.

### Projection to the existing plan model

`outline_to_content_plan(outline) -> ContentPlan` keeps the existing plan panel and the existing
`analyze` and `rewrite` routes working on a graph-made draft:

| `ParagraphPlan` field | Value |
|---|---|
| `paragraph_id` | the outline paragraph id |
| `index` | position among body paragraphs, from 0 |
| `theme` | the lead unit's text |
| `emphasis` | resolved emphasis of the owner |
| `important_points` | texts of the other written units |
| `details` | one `ClarifyingDetail` per evidence unit (`detail_type="fact"`) and per gap (`detail_type="constraint"`, text "Missing: {label}") |
| `sentence_count_min`, `_max`, `words_per_sentence_min`, `_max` | the paragraph's ranges, clamped to the field bounds |
| `desired_role` | `opening` to `"intro"`, `body` to `"body"`, `closing` to `"conclusion"` |

Greeting and sign-off are not in the `ContentPlan`.

## 3.3 Outline to draft

File `assistant_api/graph/compose.py`.

### The brief

`build_brief(graph, outline, paragraph_ids) -> WritingBrief` is everything a writer (a program or
a model) needs, and nothing else:

```python
class WritingBrief(BaseModel):
    doc_type: DocType
    title: str
    reader: str
    person: Person
    style_brief: str
    target_words: IntRange
    paragraphs: list[OutlineParagraph]      # only those requested
    neighbours: dict[str, str]              # paragraph id -> one-line summary of the paragraphs around it
    rules: list[str]                        # the fixed rules below, as sentences
```

Fixed rules, sent with every brief and enforced by the validator:

1. Write only what the units say. Do not add facts, numbers, names or claims.
2. Keep every number and name exactly as given.
3. Each `[missing: ...]` placeholder listed for a unit appears once, unchanged, in that unit's
   sentence.
4. Every unit with role `lead`, `sentence` or `bullet` is written. Units with role `backing` may be
   referred to but need no sentence.
5. Keep the units in the order given.
6. For each piece of evidence you use, return the exact phrase of your sentence that rests on it.
7. Do not open a paragraph with "First", "Second", "Finally" or similar. Paragraphs may be
   reordered without being rewritten.
8. Stay inside the sentence and word ranges. Follow the notes.

### Three writers, one output shape

```python
class ComposedLink(BaseModel):
    evidence_id: str
    phrase: str                     # must occur exactly once in the sentence

class ComposedSentence(BaseModel):
    node_id: str                    # the unit this sentence writes
    text: str
    links: list[ComposedLink] = []

class ComposedParagraph(BaseModel):
    id: str
    sentences: list[ComposedSentence]

class Composer(Protocol):
    name: Literal["plain", "openai", "host"]
    async def compose(self, brief: WritingBrief) -> list[ComposedParagraph]: ...
```

| Writer | What it does | When it is used |
|---|---|---|
| `PlainComposer` | No model. One sentence per written unit: the node's own text, with a full stop added if it has no closing punctuation. Placeholders are inserted before the closing punctuation of their unit's sentence. An evidence sentence links itself: `phrase` is the whole sentence without its closing punctuation. | Always available. Tests. The first draft the moment a graph exists. It plays the part the `mock` provider plays in the existing API. |
| Host writer | ChatGPT writes. It reads the brief from `get_writing_graph(include=["brief"])` and returns paragraphs through `submit_draft`. | In ChatGPT, when the writer asks for a better draft. No API key needed. |
| `OpenAIComposer` | The server calls the Responses API through the existing `OpenAIAssistantProvider._responses` with a strict JSON schema built by `strict_openai_schema`. | The board's "Update draft" button when `OPENAI_API_KEY` is set, so the board works without a chat turn. |

Which one comes first is decision D-1. The plan's order is plain, then host, then OpenAI.

The brief handed to the host writer covers the paragraphs that need writing: the out-of-date
ones, and the ones still in plain wording (`writer == "plain"`). `submit_draft` accepts those
paragraph ids and no others, so ChatGPT can improve the first plain draft but cannot overwrite a
paragraph that is up to date and already written by a model or by hand.

The plain draft is a real product state, not only a test double: it shows the writer their own
sentences in document order, which is already more than an outline, and it is the reason the
board never shows an empty draft pane.

### One validator for all three

`validate_composed(brief, composed) -> ValidationReport`, where `ValidationReport` holds
`accepted` and `rejected` (paragraph ids, in the order given), `errors` and `warnings`, each a
`ComposeIssue(code, paragraph_id, node_id, message)`. A paragraph with any error is rejected
as a whole; other paragraphs in the same call are accepted.

| Rule | Error code |
|---|---|
| The paragraph id is one that was requested | `unknown_paragraph` |
| Each sentence's `node_id` is a written unit of that paragraph | `unknown_unit` |
| Every written unit has at least one sentence, **or** is evidence linked from a sentence in the same paragraph (a writer may fold a fact into the lead sentence) | `unit_missing` |
| Sentences follow the unit order of the outline | `unit_order` |
| A linked `evidence_id` is in the `evidence_ids` of that sentence's unit or of the paragraph's lead | `link_not_connected` |
| `phrase` occurs exactly once in its sentence | `phrase_not_found` |
| Every number in a sentence occurs in the text of its unit, or in the text or quote of evidence linked from that sentence, or in a requirement the unit addresses | `number_not_backed` |
| Each placeholder of the unit appears exactly once, unchanged | `placeholder_missing` |
| No other `[missing: ...]` token appears | `placeholder_unexpected` |
| No sentence for a `backing` unit (omitted and unconfirmed nodes are not in the brief, so a sentence for one is `unknown_unit`) | `unit_not_written` |
| A sentence is not empty, has no line break, and has at most 60 words | `sentence_malformed` |

Numbers are whole tokens as `evidence.number_tokens` finds them for `number_not_in_source` (2.9),
compared as text: "14 January" gives `14`, never `4`. Number words ("seven") are not
caught. That limit is stated in the UI help and in the README.

Warnings, which never reject: sentence count outside the paragraph's range
(`sentence_count_out_of_range`), a sentence outside its word range (`sentence_out_of_range`).

`added_word_spans(sentence, material) -> list[tuple[int, int]]` finds words the writer added:
content words (not in a list of about 150 function words, three letters or more) and capitalised
names in the sentence that do not occur, after lower-casing and stripping `s`, `es`, `ed`, `ing`,
in the unit's text, its evidence texts, its quotes or its requirement texts. The spans are stored
with the sentence and shown only when the reader turns on "Show words not in your graph". For the
plain writer the list is empty by construction, and a test asserts that. It is a heuristic with
known false positives (synonyms, inflections) and is never an error.

`OpenAIComposer` failure handling: one retry with the validator's errors appended to the prompt;
if the paragraph is rejected again it is written by `PlainComposer` and the result carries the
issue `composer_fell_back`. The draft is never left with a hole.

## 3.4 The stored draft and its map

File `assistant_api/graph/draft.py`.

```python
class DraftLink(BaseModel):
    evidence_id: str
    phrase: str
    char_start: int                 # offsets into the full draft text, code points
    char_end: int

class DraftSentence(BaseModel):
    id: str                         # "<paragraph id>.s<n>"
    node_id: str | None             # None for the greeting and sign-off
    selector: TextSelector          # kind="sentence", paragraph_id, sentence_id, prefix, suffix
    links: list[DraftLink] = []
    placeholders: list[str] = []    # gap node ids rendered in this sentence
    added: list[tuple[int, int]] = []   # spans relative to the sentence
    words: int
    link_lost: bool = False

class DraftParagraph(BaseModel):
    id: str
    owner_id: str | None
    role: Literal["greeting", "opening", "body", "closing", "sign_off"]
    thread: int | None
    fingerprint: str
    char_start: int
    char_end: int
    sentences: list[DraftSentence]
    writer: Literal["system", "plain", "openai", "host", "manual"]
    composed_at: str

class GraphDraft(BaseModel):
    graph_version: int              # the graph version this draft was last brought up to date with
    revision_id: str                # equals WritingSession.revision_id when in sync
    text: str
    paragraphs: list[DraftParagraph]
    previous: dict[str, str] = {}   # paragraph id -> its text before the last update, changed ones only

class DraftStatus(BaseModel):
    overall: Literal["none", "in_sync", "reordered", "out_of_date"]
    paragraphs: dict[str, Literal["fresh", "stale", "new", "removed"]]
    manual: list[str] = []          # paragraphs edited by hand (writer "manual")
```

Every function in `draft.py` takes the graph and the stored draft and returns new values. Loading
them from the session and saving the result is `service.py`'s job (S9), so the draft functions are
pure and the tests in S8 need no store.

Assembly, `assemble(outline, composed, *, previous=None, kept=(), revision_id=None,
graph_version, writer="plain") -> GraphDraft`:

1. Paragraph text is its sentences joined by one space. A bullet unit is a line of its own that
   starts with `- `: `"\n- "` before it, or just `"- "` when it opens the paragraph; a sentence after
   a bullet starts a new line. The greeting and sign-off are their literals, copied as stored when
   their fingerprint is unchanged. An empty literal is no paragraph text: its paragraph gets a
   zero-length span and no sentence. A paragraph in `kept` is copied from `previous` byte for byte.
2. The draft text is the non-empty paragraphs in outline order joined by `"\n\n"`. That is the
   separator the existing `mock_engine` splits on, so `analyze_session` sees the same paragraphs.
   The revision id is the one given, else the previous one when the text is unchanged, else a new
   `new_id("rev")`.
3. Offsets are computed while joining. Sentence selectors are built from the known sentence
   strings with `anchors.selector_for(text, revision_id, start, end, "sentence")`. Sentences are
   never found by splitting the finished text with a regular expression; the existing sentence
   pattern would split on a `?` or `!` inside a sentence.
4. Link offsets are `sentence start + sentence.index(phrase)`.
5. Self-check before saving: for every sentence, `text[char_start:char_end] == selector.exact`; for
   every link, the slice equals the phrase. A failure raises; it means a bug, not bad input.

Saving, inside one `SessionStore.update_session` call: `session.graph_draft = draft`,
`session.source_markdown = draft.text`, `session.content_plan = outline_to_content_plan(outline)`.
If the text changed: `session.revision_id = new_id("rev")` and `annotations` and
`rewrite_suggestions` are cleared, which is what the `PUT` route already does when the text
changes. The same mutator appends a version to the graph's history and advances
`session.history_seq` (8.4); every accepted change set does the same.

## 3.5 What a graph edit does to the draft

A graph edit never rewrites the draft by itself. It makes some paragraphs out of date, and says
which.

**Fingerprint.** For each outline paragraph, `canonical_sha256` of a dict holding: the owner id
and role; every unit (node id, kind, role, text, quotes, evidence ids with their texts, addressed
requirement texts, gap labels, resolved ranges, note); the paragraph's resolved ranges; the notes
chain; and the document fields that every writer reads (`doc_type`, `reader`, `person`,
`style.brief`, `target_words`). The paragraph's **position is not included**.

`draft_status(graph, draft) -> DraftStatus` compares the outline's fingerprints with the stored
ones:

| Paragraph status | Condition |
|---|---|
| `fresh` | stored fingerprint equals the outline's |
| `stale` | both exist and differ |
| `new` | in the outline, not in the draft |
| `removed` | in the draft, not in the outline |

Overall: `none` (no draft yet), `in_sync` (all fresh, same order), `reordered` (all fresh, order
differs), `out_of_date` (anything else).

What each kind of edit does:

| Edit | Paragraphs that go out of date |
|---|---|
| Edit the text of a point, evidence or gap | The paragraph it is written in. Evidence that backs several points: each of those paragraphs. |
| Change a node's role, note or ranges | Its paragraph. A role change between `sentence` and `paragraph` also creates or removes a paragraph. |
| Add or remove evidence, a child point or a gap | The parent's paragraph. |
| Reconnect evidence from point B to point C | B's paragraph and C's paragraph. |
| Fill a gap | The owner's paragraph (the placeholder is replaced by a sentence). |
| Confirm unconfirmed evidence | The parent's paragraph (it is now written). |
| Reorder top-level points | None. Status becomes `reordered`; the update only reassembles. |
| Change the document's free-form brief, person or target length | All of them. |
| Change the greeting or sign-off | That one line. |
| Add or edit a requirement | Paragraphs of points that address it. |

`regenerate(graph, draft, scope="stale", composer=None) -> (GraphDraft, DraftUpdate)`, where
`scope` is `"stale"` (default), `"all"`, or a list of body paragraph ids; the default composer is
`PlainComposer`:

1. Compute status. Choose the body paragraphs to write: stale and new ones for `"stale"`, every
   one for `"all"`, exactly those listed for a list. A listed id that is not a body paragraph of
   the outline raises `GraphError("unknown_paragraph")`, `p_greeting` and `p_signoff` included.
   With `"stale"` or `"all"`, a paragraph edited by hand is not written and goes to `rejected` with
   `edited_by_hand` (see below).
2. If anything is chosen, build the brief for those paragraphs only and call the composer once;
   validate. Rejected paragraphs keep their old text and stay stale; a rejected `new` paragraph is
   left out and stays `new`. A chosen paragraph the composer does not return is rejected with
   `paragraph_missing`. Nothing chosen means no composer call (a pure reorder, a greeting change).
3. Keep every other stored paragraph **byte for byte**. Drop removed ones.
4. Assemble in outline order, rebuild all offsets and selectors (they shift when an earlier
   paragraph changes length). Return the draft and the update; the caller saves.

```python
class DraftUpdate(BaseModel):
    revision_id: str
    changed: list[str]              # paragraph ids rewritten, in outline order
    kept: list[str]                 # stored body paragraphs carried over and not rejected
    removed: list[str]
    rejected: list[RejectedParagraph]   # {id, errors: list[ComposeIssue]}
    words: int                      # body words, the fixed lines not counted
    findings: list[Finding]         # compute_findings(graph, draft=new draft)
```

`changed`, `kept` and `removed` list the opening, the thread paragraphs and the closing. The two
fixed lines, `p_greeting` and `p_signoff`, are never listed: they are copied from the style on
every assembly and are not "rewritten" in any sense the writer cares about. The board's toast
counts the same lists.

"Only what you changed gets rewritten" is the behaviour the demos prove: after editing one piece
of evidence, the other paragraphs are identical strings.

Paragraph order is left out of the fingerprint on purpose (decision D-13). The price is rule 7 of
the brief: no "First", "Finally". The benefit is that dragging a paragraph does not cost a model
call and does not change wording the writer already accepted.

### When the draft text was changed outside the graph

The web app can still edit `source_markdown` directly. `edited_by_hand(draft, text)` is true when
a draft exists and `text != draft.text`; then `reconcile(draft, text, revision_id)` runs (S9 calls
it from the `PUT` route and on the next read) and returns the draft mapped onto the new text:

- Paragraphs are found first. The new text is split on `"\n\n"`. Each stored paragraph whose text
  is unchanged anchors to an equal block, greedily and in order. Between two anchors, with k stored
  paragraphs and m blocks: one to one when k = m; blocks with no paragraph join the paragraph
  before them (or the one after, at the start), so a paragraph added by hand belongs to its
  neighbour; paragraphs with no block get an empty span; otherwise the first paragraph takes all
  the blocks and the others are empty.
- Each sentence is re-found with `anchors.locate_selector`, or as text that occurs once inside its
  paragraph's span. Found: its selector and link offsets move with it. Not found: `link_lost =
  True`, its links and added-word spans are cleared, and there is a `link_lost` finding.
- A paragraph whose text differs from what was composed gets `writer = "manual"`.
- `regenerate` with scope `"stale"` or `"all"` skips manual paragraphs and lists them in
  `rejected` with the error `edited_by_hand`; other paragraphs are still written, and the manual
  text survives byte for byte. Rewriting one needs its id in `scope`, which writes it fresh and
  clears its `link_lost` sentences. The board says so before it does it: "You edited this
  paragraph by hand. Updating replaces your edit."

Inside the ChatGPT widget the draft is read-only: the point of the product is that the document
changes by changing its structure. Free editing stays in the web app and in the chat.

## 3.6 Tracing

Two directions, both answered from stored data, no model involved.

**From a sentence to its support.** `trace_sentence(graph, draft, sentence_id=None, *,
text=None)` returns:

```python
class SentenceTrace(BaseModel):
    sentence_id: str
    sentence: str
    paragraph: str                  # "Paragraph 2 of 4", "Greeting", "Sign-off"
    node: TraceNode | None          # id, kind, text, becomes, status, thread; None for fixed lines
    evidence: list[TraceEvidence]   # id, text, basis, phrase (the words of the sentence it backs),
                                    # note ("You said this" for stated evidence),
                                    # quote: {source_label, locator "chars:73-125", exact,
                                    #         before, after} or None
    requirements: list[TraceRequirement]  # the reader needs the node addresses: id, text, quote
                                    # (the job-posting words, shaped like an evidence quote, or None)
    gaps: list[str]                 # questions of the open placeholders in the sentence
    added_words: list[str]
    writer: str                     # who wrote the paragraph
    note: str | None                # the honest-trace line of the table below, when one applies
```

Linked evidence comes first, with its phrase; the unit's other evidence follows with no phrase.

`before` and `after` are up to 80 characters of the source on each side of the quote, so the
reader sees the quote in its context.

A sentence can also be looked up by a fragment of its text (`trace_sentence(graph, draft,
text="6 working days")`), which is what the model uses when the writer asks "where does the six
days figure come from?". The fragment must match exactly one sentence, by the same rule as quotes.
Errors: `sentence_not_found` (no such id, no sentence contains the fragment, or neither given) and
`sentence_ambiguous` (the message names every matching sentence id and its text).

**From a node to its sentences.** `trace_node(graph, draft, node_id) -> NodeTrace(node_id,
written, linked)` returns the sentences written from that node and, for evidence, the sentences
that link to it (each `{id, paragraph_id, text, phrase}`). An unknown id is `unknown_node`. The
widget does this lookup locally from the map it already holds.

What a trace can honestly say:

| Case | What is shown |
|---|---|
| Sentence from a point with quoted evidence | The point, each piece of evidence, each exact quote with its place in the source. |
| Sentence from a point with stated evidence | The evidence, marked "You said this". No quote. |
| Sentence from a point with no support | The point, and "Nothing backs this yet." |
| Sentence with a placeholder | The gap's question. |
| Greeting or sign-off | "Fixed line from Style." |
| Sentence whose link was lost | "Edited outside the graph. Update the draft to restore the link." |

## 3.7 Module map

| File in `assistant_api/graph/` | Holds | Imports |
|---|---|---|
| `models.py` | 2.2 types, `Change` union, `ChangeResult`, `Issue`, and the stored draft types `GraphDraft`, `DraftParagraph`, `DraftSentence`, `DraftLink` with the `Writer` and `ParagraphRole` literals (3.4: kept here because `WritingSession` holds them and `draft.py` imports `outline.py`, which imports `assistant_api.models`) | `primitives` (incl. `Emphasis`; importing `models` would be circular once `WritingSession` holds a graph) |
| `profiles.py` | per document type defaults and expectations | `models` |
| `rules.py` | `validate_graph` (returns problems), `check_graph` (raises), `GraphError`, `renumber_positions`, `assign_threads` | `models`, `evidence` |
| `evidence.py` | `locate_quote`, `make_quote_ref`, `verify_quote_ref`, `resolve_locator`, `locator`, `canonical_sha256`, `text_sha256`, `span_sha256`, `make_source`, `number_tokens`, `missing_numbers`, `initial_basis`, `basis_after_text_edit`, `QuoteError` | `models` |
| `ops.py` | `apply_changes` | `models`, `rules`, `evidence`, `profiles` |
| `findings.py` | `mark_reachability`, `compute_findings`, `summarise` | `models`, `outline` |
| `outline.py` | `build_outline`, `resolve_style`, `describe_roles`, `assign_threads`, `count_words`, `outline_to_content_plan` | `models`, `evidence` |
| `compose.py` | `WritingBrief`, `build_brief`, `PlainComposer`, `OpenAIComposer`, `validate_composed`, `added_word_spans` | `models`, `outline`, `providers` (OpenAI only) |
| `draft.py` | `DraftStatus`, `DraftUpdate`, `assemble`, `draft_status`, `regenerate`, `reconcile`, `edited_by_hand`, `trace_sentence`, `trace_node` | `models`, `outline`, `compose`, `findings`, `anchors` |
| `sources.py` | `draft_with_sources` (8.5) | `models`, `draft` |
| `history.py` | `Checkpoint`, `HistoryRead`, `HistoryCompare`, `compare`, `describe_checkpoint`, the JSONL reader and writer (8.4) | `models`, `draft`, `evidence`, `outline`, `rules` |
| `views.py` | `GraphSummary`, `BoardView` builders (part 4), `source_use` (8.5) | all of the above |
| `service.py` | `create_graph`, `change_graph`, `update_draft`, `submit_draft`, `load_board`, `history`, `restore`, `name_version`: each one a `SessionStore.update_session` or `get` | all of the above, `storage` |

`service.py` and the JSONL writer in `history.py`, which it calls from inside `update_session`,
are the only code that touches storage. Everything above it is pure functions over
models, which is what makes the tests in part 7 small.
