# 8. View modes, version history, sources, name and tunnel

The owner settled four things on 2026-12-08, after parts 1 to 7 were written. This part holds the
design for all of them. Where it disagrees with an earlier part, this part wins; the earlier part
carries a pointer here. The steps that build it are in part 7 (S10A, S10B, S17A, S17B, and
additions to S15, S18 and S19).

## 8.1 What was decided

| Decision | Before | Now |
|---|---|---|
| D-2 board or canvas | One structured board | Three view modes over the same data: **Board**, **Map** and **Document**. The owner chooses after seeing them in ChatGPT (S19). |
| D-5 tunnel | Open | A `cloudflared` quick tunnel (8.6). |
| D-10 names | "Writing Graph" | "Writing Assistant" (8.2). |
| New: version history | Left out (2.12, 5.14) | Every saved state of the graph and the draft is kept. Any two can be compared, any one restored, and any one named (8.4). |
| New: sources | Verified quotes and the trace | Plus "Copy with sources", where each source is used, and sources drawn on the map (8.5). |

## 8.2 The name

"Writing Assistant" is the name a person sees. It replaces "Writing Graph" in:

- `plugin.json`: `"name": "writing-assistant"` and `"displayName": "Writing Assistant"` (17
  characters; the limit is 30).
- The package directory `plugin/writing-assistant/`, the skill directory
  `skills/writing-assistant/`, the skill's `name: writing-assistant`, and its heading
  `# Writing Assistant`.
- The server key in `mcp.json` and the `value` in `agents/openai.yaml`: `writing-assistant`.
- `FastMCP("writing-assistant", ...)`, so the server reports that name in `initialize`.
- The board's `<title>`, the help text, and the README title of this plan.

These keep their names, on purpose:

| Kept | Why |
|---|---|
| Tool names `…_writing_graph` | They name the object the tool acts on. `create_writing_graph` tells the model what it is making. `create_writing_assistant` would read as "make an assistant". |
| Python package `writing_graph_mcp`, module `assistant_api/graph/`, CLI `writing-graph-mcp` | Internal. No one sees them. |
| Environment variables `WRITING_GRAPH_*` | The prefix `WRITING_ASSISTANT_` already belongs to the base app (`WRITING_ASSISTANT_DATA_DIR`, `WRITING_ASSISTANT_STARTUP_TOKEN` and six more). If the two shared it, the desktop app's settings would change the plugin's. |
| Resource URI `ui://writing-graph/v1/board.html` | The host caches by URI. Changing it later costs nothing; there is no reason to now. |
| Branch `wip/writing-graph-plugin`, this plan's directory | Already referenced from every part. |

`test_plugin_package.py` asserts both new names, and that no file under `plugin/` contains
"Writing Graph".

## 8.3 View modes

### Why three

The owner wants to see which presentation works inside ChatGPT before choosing one. So three
modes are built, each to the same standard of correctness. None has its own server data. A mode
is a different drawing of the same `BoardView`, with the same reducer, the same actions and the
same `board_edit` calls. Anything that works in one mode is correct in all three, because the
server decides.

| Mode | What it is | Best at |
|---|---|---|
| **Board** | The structured board of part 5: thread rails, rows, chips and sockets on the left, the draft on the right. | Editing the argument in document order. |
| **Map** | A node-link canvas. Sources, evidence, points, the main point, the ask and, for a cover letter, the requirements are nodes, and the relations are edges. The draft stays on the right. | Seeing where everything comes from and what connects to what. |
| **Document** | The draft as one column of prose. Under each paragraph is the point it came from, the evidence and the source words, with numbered references to a source list at the end. No separate draft pane. | Reading the result with its receipts. |

### Shared rules

- **Switching.** A `ModeSwitch` sits in the top bar: three buttons, "Board", "Map" and
  "Document", in a `role="tablist"`. Arrow keys move between them. The control has a fixed width,
  so the top bar does not move when the mode changes (5.13, step 7).
- **The first mode.** In order of precedence: the `mode` argument of `open_writing_graph`, then
  the saved view state, then Board. The dev page's `mode=` URL parameter stands in for the tool
  argument. `open_writing_graph(session_id, mode: Literal["board", "map", "document"] | None =
  None)` copies the argument into `GraphSummary.mode`. That field is `None` in every other
  result.
- **What carries across a switch.** `selectedNode`, `selectedSentence`, an open trace and any
  pending edit. A node selected in Board is selected in Map and scrolled into view.
- **Saved.** `ViewState` gains `mode` and `mapPositions` (8.3, Map). Both go through
  `saveViewState`.
- **The inline card is not a mode.** It is the same in all three. Its two actions stay "Open
  editor" and "Copy draft". "Open editor" opens in the saved mode.
- **Below 860 px.** Board and Map use the Structure / Draft switch of 5.6. Document is already
  one column.

### Board

As specified in part 5. Nothing changes.

### Map

**Library.** `@xyflow/react` 13 (version read in 1.5). At S17A run `npm view @xyflow/react
version`, pin that exact version, and write it into 1.5. Its base stylesheet is imported into the
bundle, and esbuild inlines it. Measure `board.html` before and after the dependency is added and
put both sizes in the step's commit message. No layout library: the layout below is ours.

**Nodes.** One `MapNode` component with a variant per kind. Every node has the fixed width of a
token (`--map-node-w`, 240 px) and shows at most three lines of text. The full text is in the
detail strip under the map for the selected node, so the full text never depends on hover.

| Node | Shows |
|---|---|
| Source | Label ("Cutover notes"), kind, how many quotes come from it |
| Evidence | Its text, its basis words ("Quoted", "You said this", "Suggested by ChatGPT"), the thread colour as a left rule |
| Gap | A dashed socket with its label ("deadline") and its question |
| Point | Its text, its "becomes" label, its support marks (5.9) |
| Main point | Its text, "Opening paragraph" |
| Ask | Its text, "Closing paragraph" |
| Requirement | Its text and answered, claimed or unanswered, in words and shape |

**Edges.** They come from the graph's relations. A `supports` edge takes the thread colour of its
point; a point's link to the main point has no thread at its target (the main point has none), so it takes
the point's own. A `needs` edge (gap to owner) is dashed. An `addresses` edge (point to requirement) is a
neutral line with an arrow. A quote edge (source to evidence) is not a graph relation. It is
derived from `evidence.quote.source` and drawn thin and grey, labelled with the first four words
of the quote. Colour is never the only carrier: each edge has an `aria-label` that names both
ends and the relation.

**Layout.** A pure function, `lib/mapLayout.ts::layoutMap(view: BoardView): { nodes, edges }`.
It is deterministic and depends only on the graph's structure and order, never on text length.
So editing a node's text never moves anything.

```text
 column:   0 Sources    1 Evidence, gaps    2 Child points    3 Points    4 Requirements    5 Main point, ask
 band 1    [Cutover]    [A1] [A2]                             [A]  ---------------------->  [Main point]
 band 2                 [B1] (deadline)                       [B]                            (centred on bands)
 band 3                 (cost of delay)                       [C]                            [Ask] (below last band)
 last      Not connected: unplaced nodes in one row
```

1. Each top-level point owns one horizontal band, in outline order. A band is as tall as the
   larger of its evidence-and-gap column and its child-point column, with at least one row.
2. Within a band, child points come in outline order, each followed by its own evidence. The
   point's direct evidence comes first.
3. The main point is centred vertically on the point bands. The ask sits below the last band.
   Evidence for the ask, then evidence for the main point itself, stands in column 1 from the
   ask's row down, below every band, so it overlaps nothing and is never "Not connected".
4. Requirements (cover letter only) are in posting order. Each is level with the first point that
   addresses it, then pushed down until it overlaps nothing. Unanswered ones stack at the bottom
   of the column.
5. A source is placed at the mean height of the evidence that quotes it, then pushed down to
   remove overlaps, in source order. An unused source goes to the bottom of its column.
6. Unplaced nodes go in one row below everything, under the words "Not connected".
7. The map fits the whole graph when it opens, and again whenever its panel changes size (the host
   widens it, the window is resized), as the Fit button does.

Column gaps and row heights are tokens. The gap between a source and its quotes is wider than the others
(`QUOTE_GAP`, 136 px against `COL_GAP`, 56 px), because the link between them carries the quote's first four
words. `fitView` runs on open and after "Tidy"; it shows the whole map (padding as a percentage, 4%: a plain
number is pixels in xyflow 13), and the toolbar is a row above the canvas, not a panel over it.

**Interactions.** Every edit maps to an operation that already exists.

| Writer does | Operation |
|---|---|
| Drags from a node's handle to another node | `connect`. Evidence to point is `supports`; point to requirement is `addresses`. Any other pair is refused before the call, with the toast "These two cannot be connected." |
| Selects an edge and presses Delete, or "Disconnect" in the edge's menu | `disconnect` |
| Double-clicks a node, or presses Enter on it | The `InlineEditor` in place, then `edit` |
| Opens the node menu (the "…" button, or Shift+F10) | The same items as `RowMenu`: "Move up", "Move down", "Move under…", "Remove", "Confirm" for a suggestion |
| Drags a node | Moves it on screen only. The position is saved in `ViewState.mapPositions`; the graph does not change. Order in the document changes only through "Move up" and "Move down". |
| "Tidy" | Clears `mapPositions` and runs the layout again |
| "Fit", zoom buttons, scroll, pinch | Pan and zoom. No minimap. |

Keyboard: Tab goes through the nodes in outline order (set by `tabIndex` from the outline, not
by position). `nodesFocusable` and `edgesFocusable` are on. Focus returns to the edited node by
id after the server's `BoardView` arrives (5.11).

### Document

One centred column, as wide as the type scale allows (about 68 characters of body text).

- **Paragraphs.** Each paragraph of the draft is set as prose, with every sentence a button as in
  the draft pane. After each sentence backed by a quote comes a reference number, `[1]`, as a
  superscript button that opens the trace.
- **Receipts.** Under each paragraph, in the quieter type size, is a `ReceiptStrip`: the thread
  rule, the point's text (editable in place), its evidence chips and its gap sockets. A paragraph
  that is out of date carries the out-of-date mark of 5.7 and the words "Out of date".
- **Paragraphs not yet written.** The point's text stands in the paragraph's place, with "Not
  written yet".
- **Cover letter.** Above the first paragraph is a `RequirementChecklist`: each requirement with
  its status in words and shape, and "Answered in paragraph 4" where one is.
- **Sources.** At the end is a `SourceList`: the numbered quotes, the same numbers as in the text
  and as in "Copy with sources" (8.5). The words "Stated by the writer, no source" mark evidence
  the writer typed. Clicking an entry opens `SourcesDrawer` on that quote.
- **Updating.** "Update draft" is in the top bar, as in the other modes.

### Components added to 5.7

`ModeSwitch`, `MapView`, `MapNode`, `MapEdge`, `MapToolbar` ("Fit", "Tidy", "Zoom in", "Zoom
out"), `DocumentView`, `DocumentParagraph`, `ReceiptStrip`, `RequirementChecklist`,
`SourceList`. `SourceList` is shared by Document mode and the Sources drawer.

## 8.4 Version history

### What the writer gets

Every saved state of the graph and of the draft is kept. The writer, or ChatGPT on their behalf,
can list the versions, see what changed between any two, make an old version current again, and
give a version a name, such as "Sent to Dana". A restore is itself a new version, so nothing is
ever lost and a restore can be undone the same way.

### The record

```python
class Checkpoint(BaseModel):
    seq: int                      # 1, 2, 3 ... per session; the history's own counter
    at: str                       # now_iso()
    cause: Literal["create", "change", "draft", "restore"]
    channel: Literal["model", "board", "web", "server"]
    graph_version: int            # the graph's version after this checkpoint
    revision_id: str | None       # the draft's revision after it (3.4); None before a first draft
    ops: list[str]                # operation names of the change set, e.g. ["edit", "fill_gap"]
    summary: str                  # describe_checkpoint(): "1 detail edited." or "Paragraph 2 of 5 rewritten."
    restored_from: int | None = None
    graph_hash: str               # canonical_sha256 of the graph JSON without `version`
    words: int | None             # body words of the draft, for the length-over-time mark
    graph: WritingGraph           # full snapshot, sources included
    draft: GraphDraft | None      # full snapshot, with `previous` emptied ({})
```

`seq` is separate from `graph_version` because a draft update changes the draft and not the
graph.

### Where it is stored, and when it is written

- **File.** `<store directory>/history/<session_id>.jsonl`, next to `sessions.json`. One JSON
  object per line, of two types: `{"type": "checkpoint", ...}` and `{"type": "label", "seq": 4,
  "label": "Sent to Dana", "at": ...}`. A snapshot is a few kilobytes; there is no retention limit
  for the hackathon build.
- **Not in `sessions.json`.** The base store rewrites that whole file on every save (01, 1.2), so
  snapshots there would make every save slower.
- **The commit point is the session.** `WritingSession` gains a third field, `history_seq: int =
  0`, beside the `graph` and `graph_draft` of S9 (added in S10A). The checkpoint is appended inside the
  `SessionStore.update_session` mutator, under the store's lock, and then the session is written
  with `history_seq` set to the new `seq`. If the process dies between the two writes, the file
  has a checkpoint the session does not point to. Readers ignore every checkpoint whose `seq` is
  greater than the session's `history_seq`, and a later line with the same `seq` replaces an
  earlier one. The next append reuses the orphan's `seq`.
- **What appends a checkpoint.** `create_graph` (seq 1), every accepted change set from the model
  or the board, every draft change (`update_draft`, an accepted `submit_draft`, `reconcile` after
  the web app's `PUT`), and every restore. Rejected change sets and rejected paragraphs append
  nothing. Naming a version appends a label line and no checkpoint.
- **The `PUT` guard of S9** preserves `history_seq` as it preserves `graph` and `graph_draft`.

### Comparing two versions

`graph/history.py::compare(a: Checkpoint, b: Checkpoint) -> HistoryCompare`, a pure function.

```python
class NodeChange(BaseModel):
    id: str
    kind: NodeKind
    thread: int | None
    change: Literal["added", "removed", "edited", "moved", "restyled", "basis"]
    before: str | None            # text, or a one-line style or basis description
    after: str | None

class DiffRun(BaseModel):
    op: Literal["same", "removed", "added"]
    text: str

class ParagraphDiff(BaseModel):
    paragraph_id: str
    label: str                    # "Paragraph 2 of 5", from the later version
    change: Literal["added", "removed", "rewritten", "moved", "unchanged"]
    runs: list[DiffRun]           # word level; empty when unchanged

class HistoryCompare(BaseModel):
    from_seq: int
    to_seq: int
    nodes: list[NodeChange]       # in outline order of the later version, removed nodes last
    edges_added: list[EdgeRef]
    edges_removed: list[EdgeRef]
    style: list[str]              # "Target length: 80 to 120 words, was 60 to 100"
    paragraphs: list[ParagraphDiff]
    words: tuple[int | None, int | None]
    summary: str                  # "2 points edited, 1 detail filled. 1 paragraph rewritten, 4 unchanged."
```

The word diff tokenises with `re.findall(r"\S+|\s+", text)`, runs `difflib.SequenceMatcher` over
the tokens, and merges neighbouring tokens with the same `op`. Two properties are tested for every
pair: the `same` and `removed` runs joined give the older text exactly, and the `same` and `added`
runs give the newer text exactly. The board renders these runs as they come; it does not diff
again. `lib/diff.ts` stays for "Show changes" (5.7), which compares `draft.previous` with the
current text on the client.

The word diff has a spending limit. Spaces are tokens, so two paragraphs with no word in common
still match on every space, and `difflib` then takes time that grows with the cube of the length:
0.9 s at 300 words and 5 s at 600, measured. One compare may look at 4,000,000 token pairs
(`DIFF_BUDGET`, about 0.4 s), shared by all of its paragraphs. A paragraph that would pass the
limit keeps its common start and end as `same` and shows the middle as one `removed` run and one
`added` run; both properties above still hold. Ordinary edits stay below the limit: a 400-word
paragraph with ten edited words costs 0.86 million, and a document of twenty 150-word paragraphs,
each rewritten whole in ordinary wording, 2.8 million.

### Restoring

`service.restore(session_id, seq, expected_version) -> DraftResult`:

1. Check `expected_version` as every change does (`version_conflict`).
2. Load the checkpoint. A `seq` the session does not have is `unknown_checkpoint`.
3. If its `graph_hash` and draft text equal the current ones, refuse with `already_current`.
4. The new graph is the snapshot with `version = current + 1`. The new draft is the snapshot's
   draft with a new `revision_id`, `source_markdown` set to its text, and `previous` set to the
   text being replaced, so "Show changes" works after a restore.
5. Append a checkpoint with `cause = "restore"` and `restored_from = seq`.

The snapshot carries its own sources, so every quote in it stays valid (the append-only rule of
2.12 holds inside each snapshot). Sources added after that version leave the current graph and
stay in the history.

### Naming

`service.name_version(session_id, seq, label)`. A label is 1 to 40 characters after trimming. An
empty label removes the name. The last label line for a `seq` wins. Names are not unique; the
list shows `seq` beside each name.

### Tools

Three new tools, so thirteen in all. All three are visible to the model and the board.

| Tool | Who | Changes data | What it is for |
|---|---|---|---|
| `get_writing_graph_history` | model and board | no | List the saved versions, or compare two. |
| `restore_writing_graph` | model and board | yes, replaces the current state | Make an earlier version current again, as a new version. |
| `name_writing_graph_version` | model and board | a name only | Name a version. |

```python
# get_writing_graph_history(session_id, compare_from: int | None = None,
#                           compare_to: int | None = None, limit: int = 30)   -> HistoryRead
#     compare_to defaults to the current seq when compare_from is given
# restore_writing_graph(session_id, expected_version, seq: int)               -> DraftResult
# name_writing_graph_version(session_id, seq: int, label: str)                -> HistoryRead

class CheckpointSummary(BaseModel):     # a Checkpoint without its snapshots
    seq: int
    at: str
    cause: str
    channel: str
    summary: str
    label: str | None
    graph_version: int
    words: int | None
    restored_from: int | None

class HistoryRead(BaseModel):
    session_id: str
    current_seq: int
    entries: list[CheckpointSummary]    # newest first, at most `limit`
    compare: HistoryCompare | None = None
```

| Tool | `readOnlyHint` | `destructiveHint` | `idempotentHint` | `openWorldHint` | `_meta` |
|---|---|---|---|---|---|
| `get_writing_graph_history` | true | | | false | `ui.visibility: ["model","app"]`, `openai/widgetAccessible: true` |
| `restore_writing_graph` | false | true | false | false | the same, plus invocation texts |
| `name_writing_graph_version` | false | false | true | false | the same, plus invocation texts |

`restore_writing_graph` is marked destructive because it removes nodes from the current graph,
even though the history keeps them. The hint describes the current state, and a hint that
understates is a stated reason for rejection at review (4.4).

Invocation texts: "Reading the history" / "History read", "Restoring" / "Restored", "Naming the
version" / "Named". New error codes, with their board copy: `unknown_checkpoint` ("That version
is not in the history."), `already_current` ("This is already the current version."),
`label_too_long` ("A name can be up to 40 characters.").

The skill (4.7) gains a section:

```markdown
## History

- "What changed?", "since the first draft": call `get_writing_graph_history` with
  `compare_from`, and answer from `compare.summary` and the paragraphs that changed.
- "Go back to the version before ...": find the entry by its summary or its name, then call
  `restore_writing_graph` with its `seq`. Tell them the restore is a new version and can be undone
  the same way.
- "Save this as ...", "call this the one I sent": `name_writing_graph_version` on `current_seq`.
- After a restore, call `open_writing_graph`.
```

### On the board

- **"History"** in the top bar (the lucide `History` icon and the word) opens `HistoryPanel`, a
  drawer on the right, like `SourcesDrawer`. It loads with `get_writing_graph_history`.
- **The list.** Newest first. Each `VersionRow` shows the summary, who made it ("You", "ChatGPT",
  "The web app", "Writing Assistant" for a server-side draft update), the time ("12:41",
  and the date when it is not today), and the name as a tag. The current version is marked
  "Current".
- **Length over time.** Above the list, the `WordsOverTime` mark: one dot per checkpoint, x by
  `seq`, y by body words, the target range as a band, the selected version ringed. Its text
  equivalent reads "83 words at version 1, 105 now; target 80 to 120." It is a sparkline in the
  sense of 5.9: no axes, the end values labelled, and the band from the style.
- **Selecting a version** shows "Compare with current", "Restore this version" and "Name this
  version".
- **`CompareView`.** Paragraph diffs first, in document order, rendered with the removed and added
  styles of `DiffView` (strikethrough and underline, not colour alone). Then the node changes,
  grouped by thread, with their thread rule. Then style changes, in words.
- **Restoring** asks in place, without a dialog: "Restore version 4? The current version stays in
  the history." with "Restore" and "Cancel". Afterwards the toast reads "Restored version 4 as
  version 9."
- **Naming** is an inline text field. Enter saves; Escape cancels. The toast reads "Named."

## 8.5 Sources

What parts 2, 3 and 5 already do: a quote is checked against its source character for character
(2.6); every sentence links to its evidence and the quoted span (3.4); the trace shows the exact
words (3.6); `SourcesDrawer` shows the source with the span highlighted (5.7). Four additions:

**1. "Copy with sources".** `graph/sources.py::draft_with_sources(draft, graph) -> str`, a pure
function. The draft text with a reference number after each sentence that rests on a quote, and
a list of the quotes at the end:

```text
Eleven of 38 merchant accounts still fail reconciliation, so a cutover on 14 January would leave
them without a working ledger.[1] ...

Sources
[1] Cutover notes: "11 of 38 merchant accounts still fail reconciliation"
[2] Stated by the writer, no source: "Finance needs a deadline before the board meeting."
```

(The text above shows the format only. The exact E1 strings are in 6.3.)

- Numbers follow first use in the text. A quote used twice keeps its number.
- The number goes after the sentence's closing punctuation. A sentence resting on two quotes gets
  `[1][2]`.
- Evidence typed by the writer (`stated`) is listed as "Stated by the writer, no source".
  Unconfirmed evidence is in no paragraph (3.2), so it never appears.
- `[missing: …]` placeholders stay as they are.
- A draft with no quoted or stated evidence has no "Sources" block.

It is offered as "Copy with sources" beside "Copy draft" in the draft pane's header and in
Document mode, and to the model as `get_writing_graph(include=["draft_with_sources"])`, which
fills a new `GraphRead.draft_with_sources: str | None`. The inline card keeps its two actions.

**2. Where each source is used.** `BoardView` gains `source_use: dict[str, SourceUse]`, built in
`views.py`, with `SourceUse { quotes: int, paragraphs: list[str] }` (paragraph labels). The
Sources drawer shows "3 quotes, used in paragraphs 1 and 2", or "Not used yet".

**3. Sources on the map.** Map mode draws sources as nodes with an edge to each quote (8.3), so
where the material came from is part of the picture.

**4. History keeps sources.** A restore brings back the sources of its snapshot, so no restored
quote can point at a missing source (8.4).

Not in this build: fetching a URL or reading a PDF as a source (the writer pastes text);
citation styles; any check that a sentence follows from its quote (the limit "presence, not
entailment" in 6.8 stands).

## 8.6 The tunnel

**Choice.** A `cloudflared` quick tunnel: no account, HTTPS, free. Its hostname is new on every
start, so after each restart the ChatGPT entry's URL has to be changed (or the entry made again;
which of the two ChatGPT allows is unverified, and S19 records it in 4.13). On demo day the tunnel
is started once, in the morning, and left running.

**Install** (user level, no `sudo`), done by the builder at S12 for a first contact or, at the
latest, in S18:

1. Download the `cloudflared-linux-amd64` binary of the latest release from
   `github.com/cloudflare/cloudflared/releases` into a new, empty directory.
2. Check its SHA-256 against the checksum the release lists. Stop if it differs.
3. Move it to `~/.local/bin/cloudflared`, make it executable, and run `cloudflared --version`.
   Write the version into 1.5.

**Run.** The server and the tunnel must outlive an agent's shell, so both run as systemd user
units, never with `nohup` or `&`. `scripts/tunnel.sh` wraps them:

| Command | Does |
|---|---|
| `scripts/tunnel.sh up` | Starts `writing-assistant-tunnel` (`cloudflared tunnel --url http://127.0.0.1:8811`, `Restart=on-failure`). Waits up to 30 s for the `https://….trycloudflare.com` line in its journal. Starts `writing-assistant-mcp` (the built server, `Restart=on-failure`, `WRITING_GRAPH_PUBLIC_HOST` set to that host, `WRITING_ASSISTANT_DATA_DIR`, the variable `default_data_dir()` already reads, set to a demo directory). Checks `https://<host>/health`. Prints the URL to paste into ChatGPT, ending in `/mcp`. |
| `scripts/tunnel.sh host` | Prints the current tunnel URL, read from the journal. If it differs from the host the server was started with, says so and exits 1. |
| `scripts/tunnel.sh down` | Stops both units. |
| `scripts/tunnel.sh --dry-run up` | Prints the two `systemd-run --user` commands and does nothing. The only automated test of the script. |

`systemd-run --user` gets the PATH of the user manager, not of the shell. Pass `-E PATH="$PATH"`
so the right `python3` is found. If the tunnel restarts on its own, its hostname changes. `host`
detects this. The fix is `down`, `up`, and a new URL in ChatGPT.

**Exposure.** A quick tunnel makes the server reachable by anyone who has the URL, with no
sign-in (4.11). Only synthetic material goes through it. Run `down` after each session.

**If quick tunnels are blocked on the venue's network:** `ngrok` with a free account gives a
fixed hostname. That needs the owner to sign up, so it is the owner's step, not the builder's.

## 8.7 Checks added by this part

**Python** (layer 1 of 6.5):

| File | Tests |
|---|---|
| `test_graph_history.py` | create, two change sets and a draft update give checkpoints 1 to 4 with causes create, change, change, draft; a rejected change set adds none; the E1 to E2 compare has one rewritten paragraph whose runs are the twelve listed in the test (four removed and three added, between `same` runs), and both join properties hold; restore of checkpoint 1 after E2 gives a new graph version whose `graph_hash` equals checkpoint 1's and a draft equal to E1's text, with `previous` equal to E2's; restoring the current state is `already_current`; an unknown `seq` is `unknown_checkpoint`; a label is stored, replaced, and removed by an empty string; a 41-character label is `label_too_long`; an orphan line (seq above the session's `history_seq`) is ignored and then replaced by the next append; a session written before this change loads with `history_seq == 0` and its first change writes checkpoint 1 |
| `test_graph_sources.py` | E1's `draft_with_sources`: one number per distinct quoted span, in order of first use; each listed quote equals its source's text at the stored offsets; removing the numbers and the "Sources" block gives `draft.text` exactly; stated evidence is listed as "Stated by the writer, no source"; a draft without evidence has no block; `source_use` for the email gives the paragraph labels of 6.3 |

**Server** (layer 2): `tools/list` has exactly thirteen tools, and the three history tools carry
the hints above and `ui.visibility == ["model","app"]`. Over the wire: E2, then
`get_writing_graph_history` with `compare_from=1` (one rewritten paragraph), then
`restore_writing_graph` with `seq=1` (the draft text equals E1's), then
`name_writing_graph_version`. `open_writing_graph` with `mode="map"` returns
`structuredContent.mode == "map"`. `get_writing_graph` with `include=["draft_with_sources"]`
returns the string of `test_graph_sources.py`.

**Board** (layer 3): `lib/mapLayout.test.ts`: every node of both fixtures is placed in its
column; no two node rectangles overlap; changing A1's text changes no position; an unplaced node
is in the last row. `state/reducer.test.ts`: a mode switch keeps `selectedNode`; an open result
with `mode` overrides the saved mode. `check-widget.py` adds eight screenshots, so twenty-four in
all:

| Screenshot | Assertions (`text_content()`) |
|---|---|
| Email, Map, 1280 by 800, light and dark | one node per graph node and per source (counted from the seeded `BoardView`, not hard-coded); the source node "Cutover notes"; point C's node reads "nothing yet"; sockets "cost of delay" and "deadline" |
| Cover letter, Map, 1280 by 800, light | R3's node reads "No point answers this yet."; one `addresses` edge per answered requirement |
| Email, Document, 1280 by 800, light and dark | the five paragraph strings of E1; a "Sources" list containing "Cutover notes"; as many reference buttons as `test_graph_sources.py` counts |
| Email, Document, 390 by 800, light | the same paragraph strings; no horizontal scroll |
| Email, History compare after E2, 1280 by 800, light and dark | "Paragraph 2 of 5" with four removed and three added runs; "Restore this version"; after "Restore" and "Restore" again, the draft equals E1 and the toast reads "Restored version 1 as version 4." (the expected numbers are read from the seeded session, not assumed) |

Plus, in Map mode: drag evidence A2's handle onto point B, assert B's support count rises by one,
then disconnect it, assert it falls back. Stillness: the top bar, the primary button and the
draft header keep their boxes across Board and Map; the top bar and primary button keep theirs in
Document.

**ChatGPT** (layer 4, S19): steps 11 to 14 of 6.5.

**Cut order if time runs short** before S19, last-built first: `WordsOverTime`; connecting by
drag on the map (the map stays, read-only apart from the node menu); the node list of
`CompareView` (the paragraph diff stays); Document mode's requirement checklist. The history
tools, Board, Map and Document themselves are not cut: the owner asked for them in order to
choose.
