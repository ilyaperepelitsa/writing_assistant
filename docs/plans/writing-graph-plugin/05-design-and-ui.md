# 5. Design and front end

What the board looks like, how it behaves, how it is built, and how to check that it came out as
drawn. Written so that someone who has never seen a mock-up can build it.

## 5.1 The job

| | |
|---|---|
| Who uses it | Someone about to send a short message that matters: a manager asking for a decision, a person applying for a job. |
| What they need to see | Whether each thing they claim has something behind it, what each part will become in the document, and what is still missing. |
| What they need to do | Restructure fast: reword a point, move evidence, change what a node becomes, set a length, fill a hole. Then see the document follow. |
| The page's intent | **See whether this document is ready to send: every claim backed, nothing missing, the right length.** |

## 5.2 What the host allows

The board runs inside ChatGPT, whose design guidelines are requirements, not suggestions:

- System fonts only. No custom typeface, even in full screen.
- System colours for surfaces and text. No custom gradients or patterns.
- Icons are outlined and monochrome.
- An inline card has at most two actions at the bottom, no navigation inside it, no scrolling
  inside it, and sizes itself to its content.
- Rich editing belongs in full screen.
- Contrast meets WCAG AA.

So the character of this design cannot come from a typeface or a palette. It comes from
**structure, line and mark**: how the argument is laid out, one continuous coloured line per
thread, and a consistent shape for "something is missing here".

## 5.3 Two ideas

Everything on the board is one of two things.

**A thread.** One top-level point and everything under it. A thread has one colour. The colour
appears as a 3 px rail down the left edge of the point's rows on the board, as the same rail
beside its paragraph in the draft, and as a 2 px underline beneath the words in the draft that
rest on evidence. Follow the colour and you have followed the argument from claim to proof to
sentence. There are at most five threads, so at most five colours.

**A socket.** A dashed, rounded outline the size of the thing that should be there, with a short
prompt inside. Every kind of "missing" uses it: a point with no support, a detail the writer has
not supplied, a suggestion waiting for confirmation, a requirement no point answers, a placeholder
in the draft. One shape means one thing to learn: a dashed outline is a hole, and clicking it is
how you fill it.

The one memorable moment is the **trace**. Click any sentence of the draft: a single line in the
thread's colour runs from the sentence to its point and on to its evidence, and the source opens
with the exact quoted words marked. Everything else on the board is quiet so that this is not.

## 5.4 Principles

1. **The outline is the left edge.** The left gutter reads, top to bottom, "Opening, Paragraph 2,
   Paragraph 3, Closing". It is the document's skeleton, always visible, and it is what each node
   "becomes".
2. **Read a row left to right as a sentence.** The reader needs this; you say this; because of
   this.
3. **Holes are visible in place.** A missing thing is a socket where the thing would be, not a
   warning somewhere else.
4. **Colour means thread.** Nothing else uses the five thread colours. Red means a real problem
   and nothing else (decision D-7).
5. **No boxes around everything.** Rows are separated by space. Only evidence chips and sockets
   have outlines, because they are the things you pick up and put down.
6. **Nothing moves unless you moved it.** The top bar, the button, the length bar and the pane
   split keep their size and place through every state.

## 5.5 Tokens

File `apps/chatgpt-widget/src/tokens.css`. Every token reads the host's variable first and falls
back to a value chosen here. The names of the host variables follow the MCP Apps style-variable
list; confirm each against that list when building. A wrong name is harmless because the fallback
applies.

### Colour

Contrast ratios were computed with the WCAG formula against the stated background. They are
re-proved by `scripts/check-contrast.py` (5.13).

| Token | Light | Ratio on `#FFFFFF` | Dark | Ratio on `#212121` | Use |
|---|---|---|---|---|---|
| `--wg-bg` | `#FFFFFF` | | `#212121` | | pane background |
| `--wg-surface-1` | `#F5F5F5` | | `#292929` | | hover, drawer, gutter stripe |
| `--wg-surface-2` | `#EEEEEE` | | `#2F2F2F` | | target band in the length bar, pressed |
| `--wg-rule` | `#E2E2E2` | | `#393939` | | hairlines |
| `--wg-rule-strong` | `#BBBBBB` | | `#5A5A5A` | | chip outline |
| `--wg-socket` | `#929292` | 3.11 | `#7C7C7C` | 3.86 | dashed socket outline (graphical, needs 3:1) |
| `--wg-ink` | `#0D0D0D` | 19.44 | `#ECECEC` | 13.63 | text |
| `--wg-ink-2` | `#5D5D5D` | 6.58 | `#B4B4B4` | 7.77 | secondary text, gutter |
| `--wg-ink-3` | `#6E6E6E` | 5.10 | `#9A9A9A` | 5.72 | hints, counts |
| `--wg-thread-1` | `#1F5FBF` | 6.09 | `#7FB0FF` | 7.33 | blue |
| `--wg-thread-2` | `#C4490E` | 4.88 | `#FF9466` | 7.42 | vermilion |
| `--wg-thread-3` | `#0B7A5B` | 5.32 | `#4CC9A0` | 7.80 | green |
| `--wg-thread-4` | `#A8327E` | 6.14 | `#F08CC6` | 7.11 | magenta |
| `--wg-thread-5` | `#7A6400` | 5.75 | `#D9BE4A` | 8.75 | ochre |
| `--wg-danger` | `#B42318` | 6.57 | `#FF8A7D` | 7.04 | unbacked claim, invalid quote, rejected draft, errors |
| `--wg-tint-1` .. `-5` | `#E0E9F6` `#F7E6DD` `#DDECE8` `#F3E2ED` `#ECE9DB` | ink on tint 15.88 16.03 15.95 15.65 15.96 | `#2E3540` `#40312B` `#273933` `#3E3038` `#3B3727` | ink on tint 10.46 10.50 10.34 10.55 10.09 | selected sentence, selected row |
| `--wg-pill-bg` / `--wg-pill-ink` | `#0D0D0D` / `#FFFFFF` | | `#ECECEC` / `#212121` | | the one primary button |

Rules that follow from the numbers:

- Text on a tint is always `--wg-ink`. A thread colour on its own tint is between 4.02 and 4.98,
  which is not reliably AA for text.
- Thread colours are used for lines and marks (which need 3:1) and for the paragraph number in
  the draft margin (which is text; all five pass 4.5:1 on the background).
- A thread is never identified by colour alone. Its paragraph number is always next to the rail.
- The five hues were picked to stay apart under the common forms of colour blindness: blue,
  vermilion, bluish green, reddish purple and a dark yellow follow the Okabe-Ito ordering. Red and
  green are never the only difference between two things, because red is not a thread colour.

The host's surface colours may differ from the fallbacks. On load and on every theme change the
board computes, with the same contrast function as the test, the ratio of `--wg-ink-3` and each
thread colour against the actual background. If any text pair falls below 4.5, the board sets
`data-wg-safe` on its root, which switches backgrounds to the fallback values above. Thirty lines,
and it means the ratios in this table are the worst case, not a hope.

### Type

| Token | Value | Use |
|---|---|---|
| `--wg-font` | `var(--font-sans, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif)` | everything |
| `--wg-text-xs` | 12 px / 16 px | counts, gutter second line |
| `--wg-text-sm` | 13 px / 18 px | gutter, chips, buttons |
| `--wg-text-md` | 14 px / 20 px | node text, controls |
| `--wg-text-lg` | 16 px / 26 px | the draft |
| `--wg-text-xl` | 20 px / 26 px | the document title |
| weights | 400, 500, 600 | body; labels and the main point; the title |

- The main point and the ask are set in weight 500. Points are 400. That is the whole hierarchy
  of the spine; size does not change.
- Numbers that sit in columns (counts, word totals) use `font-variant-numeric: tabular-nums`.
- The draft is set at 16 px with a line length capped at 68 characters (`max-width: 68ch`).
- Sentence case everywhere. No capitals for labels, no letter-spacing, no monospace.

### Space, shape, line

| Token | Value |
|---|---|
| Spacing scale | 4, 8, 12, 16, 24, 32 px |
| Row padding | 8 px top and bottom |
| Gap between threads | 16 px |
| Pane padding | 24 px; 16 px below 860 px wide |
| Radius | 6 px chips and fields; 10 px popovers and sheets; full for pills |
| Hairline | 1 px `--wg-rule` |
| Chip outline | 1 px `--wg-rule-strong` |
| Socket outline | 1.5 px dashed `--wg-socket`, dash 4 gap 3 |
| Thread rail | 3 px, square ends, runs the full height of the thread's rows |
| Link underline | 2 px, 3 px below the baseline (`text-decoration-thickness`, `text-underline-offset`) |
| Shadow | popovers only: `var(--shadow-md, 0 4px 16px rgb(0 0 0 / 0.14))` |
| Focus ring | 2 px `var(--color-ring-primary, #1F5FBF)`, 2 px offset, on every focusable thing |
| Minimum target | 44 by 44 px, by padding if the visible thing is smaller |

### Motion

| What | Duration | Easing | Trigger |
|---|---|---|---|
| Press and hover feedback | 120 ms | ease-out | the pointer |
| Row or chip takes its new place | 180 ms | `cubic-bezier(.2,.8,.2,1)` | the writer moved it (View Transitions API; without support it jumps) |
| Trace line draws | 160 ms | ease-out | the writer clicked a sentence |
| Draft update | 220 ms cross-fade of changed paragraphs, then their tint fades over 1200 ms | ease-in-out | the writer pressed "Update draft" |

Nothing animates on load. Nothing animates on its own. Under `prefers-reduced-motion: reduce`
every duration is 0 and the tint simply appears and is removed after 1200 ms.

## 5.6 Layouts

The board measures its own container, not the window (`container-type: inline-size`).

The layouts below are those of Board mode. Map and Document modes (8.3) draw the same
`BoardView` and keep the same top bar, draft pane rules, popovers and drawers.

### Inline card (in the conversation)

Summary only. Drawn entirely from `GraphSummary`. No editing, no scrolling, two actions.

```text
+------------------------------------------------------------------------+
|  Move the Atlas cutover to 28 January                                  |
|  Email to Dana Okafor, VP Operations                                   |
|                                                                        |
|  We should move the Atlas cutover from 14 January to 28 January.       |
|                                                                        |
|  | 1  The billing data is not ready for a 14 January…    ● ●     2    |
|  | 2  Cutting over on the original date would cost…      ● ◌     1, 1 missing
|  | 3  Customers will not notice the delay.               ○       nothing yet
|    Ask  Please approve the 28 January date.              ◌       1 missing
|                                                                        |
|  83 words   ▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂[▒▒▒▒▒▒▒▒▒▒▒▒]      aiming for 80 to 140  |
|                                                                        |
|  1 point has nothing behind it. 2 details are missing.                 |
|                                                                        |
|  ( Open editor )    Copy draft                                         |
+------------------------------------------------------------------------+
```

- The `|` before each point is its thread rail. Point text is cut to one line with an ellipsis.
- The marks are the support map (5.9). The words to their right say the same thing.
- "Open editor" is the primary pill. The second action is a plain text button: "Update draft"
  while any paragraph is out of date, otherwise "Copy draft". "Write draft" is kept for a graph
  with no draft at all, which creation normally prevents (3.1).
- The findings line is built from the per-code counts in `summary.findings.by_code`, problems
  first, at most three clauses, hints never:

  | Code | One | More than one |
  |---|---|---|
  | `no_support` | "1 point has nothing behind it." | "{n} points have nothing behind them." |
  | `requirement_unaddressed` | "1 requirement has no answer yet." | "{n} requirements have no answer yet." |
  | `quote_invalid` | "1 quote no longer matches its source." | "{n} quotes no longer match their sources." |
  | `open_gap` | "1 detail is missing." | "{n} details are missing." |
  | `unconfirmed_evidence` | "1 suggestion is waiting for you." | "{n} suggestions are waiting for you." |

  When there is nothing to report: "Every point is backed and nothing is missing."

### Full screen, 1180 px and wider

```text
+--------------------------------------------------------------------------------------------------------------+
| Move the Atlas cutover to 28 January      Email to Dana Okafor        Style   Sources   ( Update draft  1 )  |
+--------------------------------------------------------------------+-----------------------------------------+
|  Becomes          You say                       Because             |  83 words ▂▂▂▂▂▂▂[▒▒▒▒▒▒]  80 to 140    |
|                                                                     |  ▁▃▃ ▅▂▄ ▃ ▂                 Copy draft |
|  Opening          We should move the Atlas                          |                                         |
|  1 to 4 sentences cutover from 14 January to                        |     Hi Dana,                            |
|                   28 January.                                       |                                         |
|                                                                     |  1  We should move the Atlas cutover    |
| ┃Paragraph 2      The billing data is not     [ In the 4 December ] | from 14 January to 28 January.          |
| ┃1 to 4           ready for a 14 January      [ test run, 11 of…  ] |                                         |
| ┃sentences        cutover.                    [ The vendor's      ] | ┃2  The billing data is not ready for   |
| ┃                 ● ●  2 pieces               [ ledger fix ships… ] | ┃a 14 January cutover. In the 4         |
| ┃                                             ┆ + Add support     ┆ | ┃December test run, 11 of 38 merchant   |
|                                                                     | ┃accounts still failed reconciliation.  |
| ┃Paragraph 3      Cutting over on the         [ The last manual   ] | ┃The vendor's ledger fix ships on 9     |
| ┃1 to 4           original date would cost    [ reconciliation…   ] | ┃January.                               |
| ┃sentences        more than waiting.          ┆ cost of delay     ┆ |                                         |
| ┃                 ● ◌  1 piece, 1 missing     ┆ What would two…   ┆ | ┃3  Cutting over on the original date   |
|                                                                     | ┃would cost more than waiting           |
| ┃Paragraph 4      Customers will not          ┆ Nothing backs     ┆ | ┃┆cost of delay┆. The last manual…      |
| ┃1 to 4           notice the delay.           ┆ this yet.         ┆ |                                         |
| ┃sentences        ○  nothing yet              ┆ + Add support     ┆ |  …                                      |
|                                                                     |                                         |
|  Closing          Please approve the          ┆ deadline          ┆ |                                         |
|  1 to 4 sentences 28 January date.            ┆ By when do you…   ┆ |                                         |
|                                                                     |                                         |
|  + Add a point                                                      |                                         |
+--------------------------------------------------------------------+-----------------------------------------+
```

- Columns of the board: rail 3 px, "Becomes" 132 px, "Reader needs" 208 px (only when the graph
  has requirements), "You say" and "Because" share the rest equally with a minimum of 260 px each.
- The board takes 60% of the width, the draft 40% with a minimum of 380 px. The split is fixed;
  there is no drag handle.
- Each pane scrolls by itself. The top bar and the draft's header (length bar, rhythm strip, "Copy
  draft") do not scroll.
- `[ ... ]` is an evidence chip. `┆ ... ┆` is a socket.

With requirements (the cover letter), the row reads across three lanes, and a requirement that no
point answers makes a socket in the "You say" lane:

```text
|  Becomes        Role requirements             You say                        Because                  |
|                                                                                                       |
| ┃Paragraph 3    ● Hands-on experience with    I have used Spark and Airflow   [ I rebuilt the nightly… ]|
| ┃1 to 5           Spark and Airflow.          on the pipelines I own.         [ I moved 120 scheduled… ]|
| ┃sentences                                    ● ● ● ◌  3 pieces, 1 to confirm [ I mentored 4 junior…   ]|
| ┃                                                                             ┆ Suggested by ChatGPT   ┆|
| ┃                                                                             ┆ I led a team of 6…     ┆|
| ┃                                                                             ┆ Confirm     Remove     ┆|
|                                                                                                       |
|  Not answered   ○ Experience leading a small  ┆ No point answers this yet.  ┆                         |
|                   team or mentoring engineers.┆ + Add a point               ┆                         |
```

### Full screen, 860 to 1179 px

The "Because" lane folds under "You say": evidence chips and sockets sit indented beneath their
point. "Reader needs" stays as a lane when present. The draft pane stays on the right.

A graph with requirements has four columns (rail, requirement lane, "You say", "Because"). Their
minimums need about 890 px and the board pane has 60% of the width, so they fit from 1480 px up.
For such a graph the fold above applies below 1500 px, not below 1180 px. A graph without
requirements keeps 1180.

### Below 860 px (phones, narrow side panels, the inline size)

One pane at a time, with a two-part switch in the top bar: "Structure" and "Draft". Everything
stacks. A requirement shows as a line above its point: "Answers: Hands-on experience with Spark
and Airflow." The trace opens as a sheet from the bottom instead of drawing a line.

### Popovers and drawers

```text
 What this becomes                         Length and style
 +----------------------------------+      +------------------------------------------+
 | (•) Its own paragraph            |      | Paragraph length                         |
 |     Leads paragraph 3.           |      |   [ - ]  2  to  4  [ + ]   sentences     |
 | ( ) One sentence in the opening  |      | Words in a sentence                      |
 |     Folded into the first        |      |   [ - ]  8  to  24 [ + ]                 |
 |     paragraph.                   |      | Support wanted                           |
 | ( ) Leave it out of this draft   |      |   [ - ]  1  to  3  [ + ]   pieces        |
 |     Kept here, not written.      |      | Note for the writer                      |
 +----------------------------------+      | [ Lead with the number.                ] |
                                           |                      Reset to document   |
                                           +------------------------------------------+

 Sources drawer (bottom of the board pane, 40% of its height)
 +--------------------------------------------------------------------------------------+
 | Cutover notes   Resume   Job posting                                          Close  |
 | …Reconciliation test run on 4 December: ▓11 of 38 merchant accounts still fail      |
 | reconciliation▓. Vendor says the ledger fix ships on 9 January. No earlier build…    |
 |                                                                                      |
 | Select any passage to use it as support.                                             |
 +--------------------------------------------------------------------------------------+
```

The Style sheet (opened from "Style" in the top bar) is the document-level version of "Length and
style": a free-text field first, "How should this sound?", with the placeholder "Direct. No
hedging. Short words."; then the same range steppers for the whole document; then greeting and
sign-off fields.

## 5.7 Components

One file each under `src/components/`. "States" lists every state that must be drawn and checked.

| Component | What it is | States |
|---|---|---|
| `AppShell` | Chooses inline card or editor from the display mode; holds the container query. | inline, full wide, full medium, narrow |
| `TopBar` | Title (click to edit), reader, "Style", "Sources", the primary button, the Structure / Draft switch when narrow. | normal, editing title |
| `UpdateButton` | The one primary pill. Fixed width (the widest label). | "Write draft", "Update draft" with a count, "Writing…" (busy, not clickable), "Up to date" (disabled) |
| `Board` | The grid of rows. | with and without the requirements lane; empty (only main point and ask) |
| `SpineRow` | One point, the main point, or the ask: gutter, text, support map, menu. | rest, hover, selected (thread tint), editing, parked (text in `--wg-ink-3`), saving, error |
| `BecomesGutter` | Two lines: what it becomes; how long. Both are buttons that open the two popovers. | normal, changed-since-draft (a 6 px dot before the first line, with the tooltip and label "Changed since the draft was written") |
| `NodeText` | Text that turns into an auto-growing field on click. Enter saves, Escape cancels, leaving the field saves. Shows a counter from 500 of 600 characters. | reading, editing, saving, rejected (message below in `--wg-danger`) |
| `RolePopover` | Radio list of the roles allowed for this node (2.5), each with one line of explanation. | |
| `StylePopover` | Range steppers and the note field. "Reset to document" clears the node's overrides. | default (inherits; values shown in `--wg-ink-3`), overridden |
| `RangeStepper` | "2 to 4" with a minus and plus on each end. Arrow keys work. Cannot cross (min never above max) or leave bounds; at a bound the button is disabled. | |
| `SupportMap` | The marks of 5.9 plus the words. | 0 to 6 marks |
| `EvidenceChip` | Outlined chip: the writer's wording; beneath it, one line in `--wg-ink-2` saying where it is from. A quote-mark icon for quoted, a person icon for stated. A grip for dragging, a menu. | quoted ("From Cutover notes"), stated ("You said this"), backing ("Not written out"; "Cited in the draft" when a sentence of the draft links it), parked, selected, dragging, invalid quote (danger outline, "This quote no longer matches its source") |
| `Socket` | Dashed outline, prompt, one or two actions. | add support; gap (label, question, a field); unconfirmed (text, "Confirm", "Remove"); unanswered requirement; busy |
| `RequirementChip` | A mark and the requirement text. Click selects it and tints the points that answer it. | answered (filled mark), claimed (dashed mark, "Its point has no support yet"), unanswered (empty mark) |
| `ThreadRail` | The 3 px line. Drawn once per thread, spanning its rows. | five colours; none for the main point and the ask |
| `RowMenu` | "Move up", "Move down", "Move under…", "Make it a top-level point", "Leave out of this draft", "Remove". | items hidden when not allowed |
| `ConfirmInline` | Replaces the row's actions in place: "Remove this point? Its 2 pieces of support stay, unconnected." with "Remove" and "Keep". | |
| `UnconnectedTray` | A strip under the board listing nodes that are not placed, each with "Connect to…". Hidden when empty. | |
| `DraftPane` | Header (length bar, rhythm strip, "Copy draft", "Show changes", "Show words not in your graph"), then paragraphs. | no draft, in sync, out of date, writing, rejected |
| `DraftParagraph` | Rail, number, sentences. | fresh, out of date (text in `--wg-ink-2` and a line above it: "Out of date. Update draft to rewrite this paragraph."), just changed (tint, fading), edited by hand |
| `Sentence` | A span that is a button. | rest, hover (surface-1), selected (thread tint), unbacked (dotted underline in `--wg-danger` plus a margin mark), link lost |
| `LinkUnderline` | The 2 px underline on a backed phrase. | rest, selected (3 px) |
| `PlaceholderPill` | A small socket inline in the text, showing the gap's label. Click goes to the gap on the board. | |
| `TraceLine` | An SVG overlay with one path from the sentence to its row and on to each linked chip. | drawn only while a sentence is selected, wide and medium layouts only |
| `TracePanel` | Heads the Sources drawer (wide) or fills a bottom sheet (narrow): the sentence, its point, each piece of evidence with its quote in context. | backed by quote, stated, nothing behind it, placeholder, fixed line, link lost (3.6) |
| `SourcesDrawer` | Tabs per source; full text; the quoted span marked; select text to use it as support. | browsing, showing a quote, picking |
| `DiffView` | Word-level changes inside a just-changed paragraph: removed words struck through in `--wg-ink-3`, added words underlined. | on, off |
| `LengthBar`, `RhythmStrip` | 5.9. | |
| `Toast` | One line, bottom centre, 4 s. Polite live region. | |
| `ErrorBanner` | A line under the top bar with one action. | load failed, session gone, graph changed elsewhere |
| `InlineCard` | 5.6. | no draft, draft in sync, draft out of date, nothing missing |

Part 8 adds the components of the two other modes (8.3: `ModeSwitch`, `MapView`, `MapNode`,
`MapEdge`, `MapToolbar`, `DocumentView`, `DocumentParagraph`, `ReceiptStrip`,
`RequirementChecklist`, `SourceList`) and of history (8.4: `HistoryPanel`, `VersionRow`,
`CompareView`, `WordsOverTime`). Their states are listed there. The top bar gains the mode switch
and "History".

Icons come from `lucide-react` (already used by the web app), outlined, 16 px, `currentColor`:
`GripVertical`, `MoreHorizontal`, `Plus`, `Quote`, `User`, `Check`, `X`, `Copy`, `RefreshCw`,
`CornerDownRight`. No icon stands without a text label or an `aria-label`.

## 5.8 Interactions

Every edit follows one path: change the local state at once, send `board_edit`, replace the local
state with the `BoardView` that returns. On an error, put back the previous state and show the
message at the place of the edit.

| The writer wants to | They do | Sent | Then |
|---|---|---|---|
| Reword something | Click the text, type, Enter | `edit` | The gutter dot appears; the paragraph in the draft goes out of date. |
| Add a point | "+ Add a point" at the foot of the spine | `add_point` | A new thread with the next free colour and an "Add support" socket. At five points the control is replaced by "Five points is the limit. Merge two to add another." |
| Add a point under a point | Row menu, "Add a point under this" | `add_point` with `parent` | |
| Back a point in their own words | "+ Add support", type | `add_evidence` | A chip marked "You said this". It counts as support; to tie it to a source, use "Quote from a source". |
| Back a point from their material | "+ Add support", "Quote from a source", select a passage, "Use this" | `add_evidence` with `quote` | A quoted chip whose wording starts as the passage; they can reword it. |
| Supply a missing detail | Type in the gap's socket | `fill_gap` | The socket becomes a chip; the placeholder in the draft goes out of date. |
| Accept a suggestion | "Confirm" on the socket | `confirm` | The socket becomes a chip marked "You said this". |
| Move evidence to another point | Drag the chip onto the point; or chip menu, "Move under…" | `move` with `to` | Both paragraphs go out of date. |
| Reorder points | Drag the row; or "Move up", "Move down" | `move` with `after` | The draft is marked "Paragraph order changed"; updating costs nothing. |
| Change what a node becomes | Click the first gutter line | `edit` with `doc_role` | Paragraph numbers renumber down the gutter. |
| Set a length or a note | Click the second gutter line | `set_style` | The gutter line shows the new range; the paragraph goes out of date. |
| Set the document's style | "Style" | `set_style` without an id | Every paragraph goes out of date. |
| Have the model find support | Socket's second action, "Ask ChatGPT to find support" | a follow-up message (4.6) | The model answers in the conversation and changes the graph. |
| Remove something | Row menu, "Remove", then "Remove" again in place | `remove` | A point's support goes to the Unconnected tray. |
| Write or update the draft | The primary button | `update_draft` | Changed paragraphs cross-fade and tint. Toast: "Draft updated. 1 paragraph rewritten, 4 unchanged." The counts are of the opening, thread and closing paragraphs; the greeting and sign-off are not counted. |
| See what changed | "Show changes" | none | Word-level changes inside the tinted paragraphs. |
| Trace a sentence | Click it | none | 5.3. Escape, or clicking empty space, clears it. |
| Trace the other way | Click a chip or a row | none | Its sentences and underlines take the selected state; the draft scrolls to the first. |
| Take the text away | "Copy draft" | none | Toast: "Copied." |

Dragging is an enhancement, built last (step S20). The row menu does everything dragging does and
is the only way with a keyboard, so it is built first.

Keyboard: Tab moves through rows, chips and sockets in reading order. Enter on a row or chip
starts editing. Arrow up and down move between rows. Alt with arrow up or down moves the focused
row or chip. `F2` opens the row menu. In the draft, arrow keys move between sentences and Enter
traces.

## 5.9 Data marks

Three marks, each answering one part of the page's intent and nothing else. They are for
monitoring: stable, readable at a glance, with no controls of their own. They are drawn as DOM and
SVG by hand; a charting library would add megabytes to a one-file board for three glyph-sized
marks. The integrity rules still hold: position and length carry the quantities, bars start at
zero, nothing is encoded by colour alone, and every mark has a text equivalent next to it.

| Part of the intent | Mark | Where |
|---|---|---|
| Is each point backed? | Support map | each point's row; the inline card |
| Is the draft the right length? | Length bar | draft header; the inline card |
| Do the sentences fit the style? | Rhythm strip | draft header |

### Support map

One mark per slot, 10 px circles, 4 px apart, in `--wg-ink` (not the thread colour: this is a
count, not an identity).

```text
 ● ● ○     two pieces of support; the style asks for at least three
 ● ◌       one piece, one thing missing
 ◌         nothing that counts yet; one thing missing
 ○         nothing at all (this one, and only this one, is drawn in --wg-danger)
```

- `●` filled: confirmed evidence, quoted or stated.
- `◌` dashed ring: a gap or an unconfirmed suggestion. The same dash as a socket.
- `○` thin ring: wanted and empty. One for each piece still short of the wanted minimum, counting
  filled and dashed marks; none once the minimum is met. The count is
  `max(0, want_min - have - open)`. Room up to the wanted maximum is not drawn: an empty ring says
  "something is owed", and nothing is owed there.
- Order: filled, then dashed, then thin. At most 6 marks; beyond that the words carry it.
- The words beside it are the text equivalent and are always shown: "2 pieces", "1 piece, 1
  missing" (a gap), "3 pieces, 1 to confirm" (a suggestion from ChatGPT), "nothing yet". The group
  has `role="img"` and an `aria-label` with the same words plus the target: "2 pieces of support,
  1 to 3 wanted".

### Length bar

A bullet graph: one quantity against a target range.

```text
 0                               80                      140           175
 |▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂▂[▒▒▒▒▒▒▒▒▒╵▒▒▒▒▒▒▒▒▒▒▒▒▒]             |
                                  ▲ now 81  ╵ after update 105
```

- The scale starts at 0 and ends at the larger of 1.25 times the target maximum, the actual count
  and the planned count.
- The target range is a band in `--wg-surface-2`, the full height of the mark (12 px).
- The actual count is a bar in `--wg-ink`, 4 px high, centred, from 0.
- The planned count is a 2 px tick in `--wg-ink-2`, full height. It is where the length will land
  if the writer updates now, in their own wording (`planned_words`, 3.2). It is drawn only while
  the draft is out of date and the two counts differ; it moves as the writer rewords, adds or
  removes things, before the draft is rewritten. When the draft is in step with the graph the tick
  is not drawn: the bar already tells the truth. The picture above is the email after the writer
  has added support for point 3 and a deadline, and before they press "Update draft" (step E3 in
  part 6).
- Words on both sides: "83 words" before, "aiming for 80 to 140" after. While the tick is drawn
  the first reads "81 words, 105 after update". Outside the range it becomes "176 words, 36 over"
  or "64 words, 16 under". The bar does not turn red: length is a hint, not a problem.
- `role="img"`, `aria-label="83 words. Target 80 to 140."`; while the tick is drawn,
  `aria-label="81 words. 105 after update. Target 80 to 140."`

### Rhythm strip

One bar per sentence, in document order: the sequence shows the rhythm, the heights show the
lengths.

```text
 24 ┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈   <- band from 6 to 24 words, in --wg-surface-2
        ▇        ▯
  ▅  ▅  █  ▃  ▆  ▯  ▄  ▃  ▅
  6 ┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈┈
  0 ───────────────────────────────
  p1 p2    p3       p4    p5
```

- Bars are 6 px wide with 2 px between them and 8 px between paragraphs; height is words, from a
  zero baseline; the strip is 44 px high and its scale ends at the larger of the allowed maximum
  plus 4 and the longest sentence.
- A bar inside the allowed band is solid `--wg-ink-2`. A bar outside it is hollow (1.5 px outline
  in `--wg-ink`), so "outside" is a difference of form, not of colour.
- The greeting and sign-off have no bars.
- Pointing at a bar highlights its sentence in the draft; clicking selects it. The strip is one
  focusable control: arrow keys step through sentences, Enter traces. The sentence in the draft is
  the large target for the same action, so the 6 px bars are never the only way.
- Words beside it: "8 sentences, 6 to 15 words" or, when some are outside, "9 sentences. 1 is
  longer than 24 words."
- When ranges differ between paragraphs, the band is drawn per paragraph segment.

## 5.10 Words

All strings live in `src/copy.ts`. Names for things, used the same way everywhere:

| Say | Not |
|---|---|
| Main point | Thesis, claim, root |
| Point | Node, argument, child |
| Support, piece of support | Evidence node, citation |
| Ask (email), Close (cover letter) | CTA, conclusion node |
| Missing detail | Gap, TODO, placeholder (except for the pill in the draft) |
| Board (the whole surface, and the first mode) | Graph, canvas, editor (except the button "Open editor") |
| Map, Document (the two other modes, 8.3) | Canvas, diagram, preview |
| Version, "History" | Checkpoint, revision, snapshot |
| Restore | Revert, rollback, undo (except the "Undo that" a writer types) |
| Out of date | Stale, dirty, invalid |
| Update draft | Regenerate, sync, rebuild |
| Leave out of this draft | Omit, disable, hide |
| Suggested by ChatGPT | Unconfirmed, AI-generated |
| Nothing backs this yet | Unsupported, invalid claim |

Messages for errors say what happened and what to do, in the interface's voice:

| Code | Message |
|---|---|
| `version_conflict` | "The graph changed. Here is the latest." |
| `unknown_session` | "This graph is no longer available. Ask ChatGPT to start a new one." |
| `too_many_threads` | "Five points is the limit. Merge two to add another." |
| `text_too_long` | "That is over 600 characters. Split it into two points." |
| `too_deep` | "A point under a point cannot have points under it." |
| `cycle` | "A point cannot sit under itself." |
| `role_not_allowed` | "This cannot become that. Pick one of the listed options." |
| `style_out_of_bounds` | "Use 1 to 16 sentences and 3 to 60 words." |
| `cannot_remove_required` | "Every document needs a main point and an ask. Edit it instead." |
| `quote_not_found` | "Those words are not in the source. Select them in Sources instead." |
| `quote_ambiguous` | "Those words appear more than once. Select the one you mean in Sources." |
| network or host failure | "That did not save. Check your connection and try again." with "Try again" |
| draft paragraph rejected | "ChatGPT's version of paragraph 3 added a number that is not in your graph, so your own wording is shown." |

Empty states are invitations: a new graph with only a main point and an ask shows, under the main
point, a socket reading "What is the first reason? + Add a point".

## 5.11 Accessibility

- The spine is a list (`role="list"`); each row is a list item containing real buttons. The draft
  is an `article` per paragraph; each sentence is a `span role="button"` with `tabindex="0"` and
  Enter and Space handlers, and so is each placeholder pill. A real `<button>` is an inline-block
  and cannot wrap across lines, so it would break a sentence that runs over two or three lines.
  A sentence that wraps is several runs of one element, and only the first run is a tab stop.
- Everything reachable and operable by keyboard (5.8). Focus is never lost after an edit: it
  returns to the row, chip or socket that was edited, by node id.
- Focus ring on everything focusable. Never removed.
- Targets at least 44 px in both directions (rows, chips and sockets are already taller; icon
  buttons get padding). The one exception is a target inside a line of running text, which is
  the sentences and the pills of the draft: WCAG 2.5.8 exempts a target whose size is set by the
  line of text it sits in, and a 44 px sentence would break the paragraph.
- Nothing is shown only on hover. A chip's source line is always visible; a tooltip only repeats
  a label that is also in `aria-label`.
- Nothing is told by colour alone: threads have numbers, unbacked sentences have a dotted
  underline and a margin mark, out-of-band bars are hollow, sockets are dashed.
- Changes are announced through one polite live region: "Saved.", "Draft updated. 1 paragraph
  rewritten.", "The graph changed. Here is the latest."
- Contrast as in 5.5, proved by script.
- Reduced motion as in 5.5.
- Text can be zoomed to 200% without loss: lanes fold by container width, nothing is clipped at a
  fixed height.

## 5.12 Front-end build

A new npm workspace, `apps/chatgpt-widget`, added to the root `workspaces`.

```text
apps/chatgpt-widget/
  package.json          # private; scripts: build, typecheck, test (vitest run)
  tsconfig.json
  build.mjs             # esbuild -> one JS, one CSS -> inlined into board.html -> copied to
                        # services/assistant-api/writing_graph_mcp/static/board.html
  src/
    main.tsx            # mounts AppShell after bridge.ready()
    tokens.css  board.css  draft.css  viz.css
    copy.ts
    bridge/
      index.ts          # the Bridge interface and chooseBridge()
      mcpApps.ts        # @modelcontextprotocol/ext-apps App
      openaiExtras.ts   # window.openai additions when present (widget state)
      dev.ts            # JSON-RPC straight to /mcp on the dev page
    state/
      store.ts          # useReducer; one BoardView plus view state
      actions.ts        # edit(), updateDraft(), trace() ... each returns to a BoardView
      selectors.ts      # sentencesForNode(), nodeForSentence(), threadOf() ...
    lib/
      offsets.ts        # sliceByCodePoints(); DOM selection -> code-point offsets
      contrast.ts       # the WCAG ratio; shared with the safe-mode guard
      diff.ts           # word-level diff for DiffView
      codes.ts          # error text -> code -> copy
      mapLayout.ts      # layoutMap(): deterministic columns for Map mode (8.3)
    components/         # 5.7
    viz/                # SupportMap.tsx  LengthBar.tsx  RhythmStrip.tsx
```

Tests sit next to the code, as `packages/ui-core/src/index.test.ts` does: `lib/offsets.test.ts`,
`lib/contrast.test.ts`, `lib/diff.test.ts`, `lib/codes.test.ts`, `state/selectors.test.ts`,
`state/reducer.test.ts`, `viz/marks.test.ts` (the mark counts of 5.9 as pure functions),
`lib/mapLayout.test.ts` (8.7).

Dependencies: `react`, `react-dom`, `lucide-react` (versions the web app already uses),
`@modelcontextprotocol/ext-apps` with its peers, `@xyflow/react` for Map mode (8.3; exact version
pinned in S17A), `@writing-assistant/contracts` and `@writing-assistant/ui-core` from the
workspace. Dev: `esbuild`. Tests run on the root `vitest`.
No router, no state library, no CSS framework, no component kit, no animation library.

The bridge is the only code that knows which host it is in:

```ts
export interface Bridge {
  ready(): Promise<HostInfo>;   // theme, displayMode, availableModes, locale, style variables
  onToolResult(cb: (summary: GraphSummary) => void): void;      // open_writing_graph results
  onHostChange(cb: (change: Partial<HostInfo>) => void): void;  // theme, size, display mode
  callTool<T>(name: string, args: object): Promise<T>;  // resolves structuredContent;
                                                        // rejects with BridgeError { code, message }
  tellModel(text: string): Promise<void>;       // model-context update; does nothing if unsupported
  say(prompt: string): Promise<void>;           // follow-up message as the user
  setDisplayMode(mode: "inline" | "fullscreen"): Promise<string>;   // resolves the mode granted
  saveViewState(state: ViewState): void;        // pane, selection, mode, mapPositions (8.3);
                                                // host widget state or sessionStorage
  copy(text: string): Promise<boolean>;
}
```

`chooseBridge()` picks `dev` when the page URL has a `session` parameter (the dev page), otherwise
`mcpApps`, and layers `openaiExtras` on top when `window.openai` exists. Components never touch
`window.openai` or the ext-apps `App` directly, which is what lets the whole board be tested on
the dev page.

Build rules:

- One output file. The script and the styles are inlined; `</script` inside the bundle is escaped.
- The build prints the size of `board.html` and fails above a budget. Set the budget to 15% above
  the first complete build; there is no measured number yet, and the host's own limit, if any, was
  not found in the documentation.
- `writing_graph_mcp/static/` is added to `.gitignore`. The server test that reads the resource
  builds the board first or is skipped with a reason; step S12 makes the skip impossible in
  `verify:plugin`.
- Root scripts: `build:widget` (workspace build), `dev:mcp` (build, then run the server with
  `WRITING_GRAPH_DEV=1`), `verify:plugin` (typecheck, vitest, build, pytest for the graph and the
  server, the Playwright check).

State: one reducer. The stored state is `{ view: BoardView | null, summary: GraphSummary | null,
host: HostInfo, ui: { mode, pane, selectedSentence, selectedNode, openPopover, drawer, pending,
error, lastChanged }, history: HistoryRead | null, compare: HistoryCompare | null }` (`mode`,
`history` and `compare` from part 8). Server data is never edited in place except optimistically inside `pending`,
which is dropped when the server's `BoardView` arrives.

## 5.13 Checks

**`scripts/check-contrast.py`** reads the colour tokens from `tokens.css`, recomputes every ratio
in 5.5 and fails if any text pair is under 4.5 or any graphical pair under 3. It prints the table.
Runs in under a second, no browser.

**`scripts/check-widget.py`** (Python Playwright with Chromium, both already installed here):

1. Start the server on a free port with `WRITING_GRAPH_DEV=1` and a temporary data directory.
2. Seed each fixture through `/dev/seed`.
3. For each of: fixture (email, cover letter), theme (light, dark), size (inline 640 by auto, full
   1280 by 800, full 1000 by 800, narrow 390 by 800): open the dev page, wait for the board,
   assert with `text_content()` (never `inner_text()`), save a screenshot to
   `.data/screenshots/<fixture>-<theme>-<size>.png`. Sixteen screenshots of Board mode; part 8
   adds eight more for Map, Document and History (8.7), twenty-four in all.
4. Assertions on content, from the fixtures: the main point's text is present; the number of
   thread rails equals the number of top-level points; the support words for point C read "nothing
   yet"; the placeholder pills read "cost of delay" and "deadline"; the length bar's label reads
   "83 words"; the rhythm strip has 8 bars; for the cover letter, the requirement "Experience
   leading a small team or mentoring engineers." has an unanswered mark and the "Suggested by
   ChatGPT" socket is present.
5. Behaviour, on the email at 1280 by 800: edit evidence A1 to the E2 wording, press "Update
   draft", assert paragraph 2's text equals the E2 string and paragraphs 1, 3, 4 and 5 are
   unchanged; click the sentence containing "11 of 38", assert the trace panel contains "11 of 38
   merchant accounts still fail reconciliation" and "Cutover notes"; fill the deadline gap, update,
   assert no pill reads "deadline".
6. Assert there were no console errors and no failed requests.
7. Layout stillness: record the bounding boxes of the top bar, the primary button, the draft
   header and the pane split before the edit, while "Writing…" shows, and after the update; assert
   they are equal.
8. The script exits non-zero on any failure and prints the screenshot paths.

Then a person, or the implementing model, **opens the screenshots and looks at them**: every
thread has a rail in both panes, the marks match the counts in the fixture, nothing is clipped,
dark mode is legible. A passing assertion with a broken picture is a failure.

## 5.14 What was considered and not chosen

| Not chosen | Why | Revisit when |
|---|---|---|
| A free-form node canvas (`@xyflow/react`) as the only view | A canvas makes the writer do layout, which is not their job; a five-point argument is a tree, and a tree reads better as an outline. | Reversed in part: the owner asked for several modes to try in ChatGPT, so Map mode (8.3) uses it with a fixed layout, beside Board and Document. Which mode leads is D-2, decided after S19. |
| A card for every node | Identical rounded boxes hide the hierarchy and waste the narrow width. | |
| Colouring evidence by which source it came from | Colour can carry one meaning. The thread is the thing the writer follows; the source is on the chip in words (decision D-7). | |
| An animation library | Three motions, all expressible in CSS and the View Transitions API (decision D-4). | A motion is needed that CSS cannot do. |
| Tailwind, a component kit | The board has about thirty small components and a strict token set; plain CSS is less to ship and nothing to configure. | |
| A custom typeface | Not allowed by the host. | |
| Editing the draft text in the board | The product's claim is that the document follows the structure. Free editing is in the web app and the chat (3.5). | Writers ask for a last-mile touch-up in place. |
| A score ("argument strength 82") | The server does not judge meaning (2.6). A number would claim that it does. | |
| A one-step Undo button | Version numbers prevent lost updates; remove asks first. | Replaced by version history (8.4): every change is a version, and restoring one is itself a version that can be restored. |
