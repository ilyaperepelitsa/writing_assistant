# 7. Implementation steps

Twenty-six steps, S0 to S21 with S10A, S10B, S17A and S17B, in the order they are built. Parts 2
to 6 and 8 say what to build; this part says in what order, with which test written first, and
how to tell a step is done. The four lettered steps and the additions to S15, S18 and S19 come
from part 8.

Nothing here has been built. Sizes are estimates, not measurements.

## 7.1 How to work through this

**Order.** Do the steps in order. The order is by risk and by dependency: the rules before the
server, the server before the board, one working loop (4.10) before anything else on the board.
A step may be split into several commits; it may not be merged with the next one.

**Test first.** Each step names its tests. Write them, run them, see them fail for the right
reason (an assertion or a missing symbol, not a typo), then write the code. If a test in this plan
is wrong, say so and fix the test and the plan together; do not loosen an assertion to get past it.

**Expected values.** The strings, counts and offsets in part 6 are the acceptance data. If the
code produces a different number, stop: either the code is wrong or a rule in part 2 or 3 is
stated badly. Decide which, and if it is the plan, correct the plan in the same commit.

**Commands.** Run from the repository root. Define once per shell (works in bash and zsh):

```bash
cd /home/yamacake/mig/writing_assistant
pt() { PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONPATH="$PWD/services/assistant-api" python3 -m pytest "$@"; }
```

Every pytest command below is `pt <file> -q`. For long output use the repository's wrapper,
`.codex-memory/slim -- <command>`, when it is present.

**What counts as passed.** The summary line shows a non-zero number passed and none skipped for
the files named. Zero collected, everything skipped, or a stale board file are failures. Report
the command and the counts, not "tests pass".

**Smallest check.** Run the step's own file while working. Run the neighbouring files once at the
end of the step. Run `npm run verify:plugin` at the four gates marked below. Run
`bash scripts/verify.sh` (the existing full gate: web build, sidecar build, desktop check) once
after S9, because S1 and S9 touch code the desktop app ships, and once at the end.

**Branch and commits.** Work on `wip/writing-graph-plugin`. Commit after each step whose check
passes, `<type>: <description>`, staging only the files the step names. Push the branch after each
gate. Merge to `master` only when gate 4 has passed.

**Do not.**

- Do not edit anything in the law-firm repository or copy code from it or from `ilyadays`.
  Part 1 lists ideas to re-implement, with their own tests.
- Do not import `mcp` from inside `assistant_api/`. The desktop sidecar freezes that package.
- Do not change `apps/web/app/page.tsx`, `apps/desktop`, or the existing routes' behaviour, apart
  from the one `PUT` change in S9.
- Do not hard-code a generated id in a test. Read ids from `created`.
- Do not use real names, real companies or real documents in fixtures, tests or screenshots.
- Do not add a dependency that part 1 does not list. If one seems needed, stop and say why.
- Do not put secrets in the repository. `OPENAI_API_KEY` comes from the environment only.

## 7.2 The steps at a glance

| Step | Builds | Size | Needs | Gate |
|---|---|---|---|---|
| S0 | Branch, baseline | | | |
| S1 | `primitives.py` split | S | S0 | |
| S2 | Graph models, profiles, structural rules | M | S1 | |
| S3 | Sources and quotes | M | S2 | |
| S4 | Change sets and versions | L | S3 | |
| S5 | Status and findings | M | S4 | |
| S6 | Outline, "becomes", planned words | M | S5 | |
| S7 | Brief, plain writer, validator | M | S6 | |
| S8 | Draft: assemble, status, update, trace | L | S7 | |
| S9 | Session fields, `PUT` guard, service, views, contracts | M | S8 | |
| S10 | Email fixture and its demo test | S | S9 | |
| S10A | Version history on the service: checkpoints, compare, restore, names | M | S10 | |
| S10B | "Copy with sources" and where each source is used | S | S10A | **Gate 1: the rules.** `pt services/assistant-api/tests -q`, then `bash scripts/verify.sh` |
| S11 | MCP server with the five loop tools | M | S10B | |
| S12 | Widget workspace, build, bridge, inline card, check scripts | L | S11 | |
| S13 | Board: spine, chips, sockets, editing | L | S12 | |
| S14 | Draft pane, "Update draft", the trace | L | S13 | **Gate 2: the loop (4.10).** `npm run verify:plugin`, screenshots looked at |
| S15 | The other eight tools, ChatGPT as writer | M | S14 | |
| S16 | Cover letter: fixture, demo test, requirement lane, suggestions | M | S15 | |
| S17 | Rest of the board: sources, style, marks, changes, narrow layout | L | S16 | |
| S17A | Map and Document modes, the mode switch | L | S17 | |
| S17B | History panel, compare, restore, names; "Copy with sources"; source use | M | S17A | **Gate 3: both demos, three modes, history.** `npm run verify:plugin`, twenty-four screenshots looked at |
| S18 | Full host bridge, skill, plugin package named Writing Assistant, the tunnel | M | S17B | |
| S19 | In ChatGPT: observe, write back, fix; the owner picks a mode | M | S18 | **Gate 4: in ChatGPT.** The script of 6.5 run, 4.13 rewritten from what was seen |
| S20 | Enhancements: dragging, the server's model writer, accessibility pass | M | S19 | |
| S21 | Submission: listing text, review cases, recording, deployment decision | S | S19, D-9, D-12 | `bash scripts/verify.sh` |

S is under about 150 lines of code and tests, M up to about 500, L more. Estimates.

Gate 2 is the first moment there is something to show. If time runs out anywhere after it, what
exists is a working demo of the brief's central claim.

## 7.3 Stage one: the rules (S0 to S10)

Pure Python. No server, no browser. Everything in this stage is checked in well under a minute.

### S0. Branch and baseline

- `git status --short` shows nothing but this plan. `git switch -c wip/writing-graph-plugin`.
- Record the tool versions: `node -v` (20 expected), `npm -v`, `python3 -V` (3.12 expected),
  `python3 -m pip show mcp | head -2` (1.27 expected; if absent, `python3 -m pip install --user
  "mcp>=1.27,<2"`).
- Run `bash scripts/verify.sh` once and keep the result. If it fails before any change, write down
  what fails; that failure is not this work's to fix, and it must not be confused with a
  regression later.
- Read parts 1 to 6 in full.

Done when: the branch exists and the baseline result is written in the first commit's message.

### S1. Split the primitives

Goal: `new_id`, `now_iso` and `TextSelector` live in `assistant_api/primitives.py`, so the graph
models can use them without importing `models.py` (1.2.1).

- Test first: `tests/test_primitives.py::test_models_reexports_primitives` (the three names
  imported from `assistant_api.models` are the same objects as in `assistant_api.primitives`).
- Change: create `primitives.py`; in `models.py` replace the three definitions with an import.
  Nothing else moves.
- Check: `pt services/assistant-api/tests/test_primitives.py services/assistant-api/tests/test_anchors.py services/assistant-api/tests/test_api.py services/assistant-api/tests/test_openai_provider.py -q`
  and `python3 scripts/export_contracts.py --check` (the schema file must be untouched).

Done when: the new test passes, the three existing files pass with the same counts as in S0, and
the contract check passes without regenerating.

### S2. Graph models, profiles, structural rules

Goal: the types of 2.2, the two profiles of 2.7, and `validate_graph` (2.4).

- Files: `assistant_api/graph/__init__.py`, `models.py`, `profiles.py`, `rules.py`;
  `tests/test_graph_rules.py`; `tests/graph_helpers.py` (a builder that makes a small valid graph
  in three lines, used by every later test file).
- Tests first (6.5, `test_graph_rules.py`): a minimal email graph is valid; a minimal cover letter
  with one requirement is valid; `too_many_threads` on the sixth top-level point; `cycle`;
  `too_deep`; `gap_owner`; `role_not_allowed`; `cannot_remove_required` is S4's, not here;
  `text_too_long`; `style_out_of_bounds`; an id with the wrong prefix for its kind is rejected;
  model JSON round-trips (`model_validate(model_dump())` is equal).
- Notes: `schema_version` is 1 and is checked on load. `validate_graph` returns a list of
  `(code, message, node_id)`; it never raises for a rule failure. Field limits are pydantic
  constraints; rule failures are codes.

Done when: `pt services/assistant-api/tests/test_graph_rules.py -q` passes with every code above
exercised by at least one test.

### S3. Sources and quotes

Goal: `evidence.py`: `locate_quote`, `verify_quote_ref`, `resolve_locator`, `span_sha256`, the
basis rules of 2.6, and the number check.

- Files: `assistant_api/graph/evidence.py`; `tests/test_graph_evidence.py`;
  `tests/fixtures_text.py` holding the three source texts of 6.1 as constants, with a test that
  asserts each text's length and sha256 against 6.1. That one test pins every offset in part 6.
- Tests first: the eleven quote rows of 6.1, each resolving to its locator; "January" is
  `quote_ambiguous`; "January" with prefix "week of 11 " is 381-388; "team of 6" is
  `quote_not_found`; `flexible_whitespace` finds a quote that spans a line break; a `QuoteRef`
  survives `model_dump_json` and back and still verifies; after the source text is changed,
  `verify_quote_ref` reports `quote_invalid`; `number_tokens("14 January")` is `{"14"}` and "4" is
  not in it; "5 working days" against the notes yields 5, "6 working days" yields nothing.
- Notes: offsets are Python string indices (code points). The board converts (S12,
  `lib/offsets.ts`). `text_sha256` is of the UTF-8 bytes.

Done when: `pt services/assistant-api/tests/test_graph_evidence.py -q` passes, including the
hash test.

### S4. Change sets and versions

Goal: `ops.py`: `apply_changes(graph, changes, *, expected_version, channel)` with the fourteen
operations of 2.10, all-or-nothing, version up by one.

- Files: `assistant_api/graph/ops.py`; `tests/test_graph_ops.py`.
- Tests first: the `test_graph_ops.py` row of 6.5, one test per sentence. Add: each operation's
  happy path on the helper graph; `connect` refuses a second parent (`second_parent`), a duplicate
  (`duplicate_edge`) and a relation the two kinds do not allow (`relation_not_allowed`); `move`
  with `to` re-parents evidence and with `after` reorders siblings; `add_evidence` with a good
  quote is `quoted`, with a bad quote from the model channel is stored `unconfirmed` and the
  change set **succeeds** with an issue; `set_style` without an id changes the document style;
  removing the main point or the ask is `cannot_remove_required`.
- Notes: work on a deep copy and return it only if every change and the final `validate_graph`
  pass. `created` maps the caller's `ref` to the new id, for nodes and sources. `producer` and
  `basis` are set from `channel`, never from the caller's payload. `updated_at` changes only on
  nodes that changed.

Done when: `pt services/assistant-api/tests/test_graph_ops.py -q` passes, and a test proves that a
failing change set leaves the input graph object equal to its copy taken before the call.

### S5. Status and findings

Goal: `findings.py`: `mark_reachability`, point and requirement status, `compute_findings`,
`summarise` (2.9).

- Files: `assistant_api/graph/findings.py`; `tests/test_graph_findings.py`.
- Tests first, on small helper graphs (the full fixtures arrive in S10 and S16): a point with
  confirmed evidence is `backed`; with only a gap, `open`; with only unconfirmed evidence, `open`;
  with nothing, `bare` and exactly one finding, `no_support`, never also `support_below_target`;
  a point with one piece where the style asks for two to three gets `support_below_target` with
  "1 of 2 to 3 pieces of support."; a requirement goes `unanswered`, `claimed`, `answered` as its
  point goes absent, bare, backed; `unconfirmed_evidence`, `open_gap`, `quote_invalid`,
  `unplaced`; messages equal the strings in 2.9 exactly; `summarise` returns counts by severity
  and by code and the first three messages.
- Notes: draft-dependent findings (`length_under`, `length_over`, `sentence_out_of_range`,
  `link_lost`) take the draft as an optional argument and are tested in S8.

Done when: `pt services/assistant-api/tests/test_graph_findings.py -q` passes.

### S6. Outline, "becomes", planned words

Goal: `outline.py`: `build_outline`, the role and label rules of 2.5, the effective style of each
paragraph (2.8), `count_words`, `plain_sentence`, `planned_words`, `outline_to_content_plan` (3.2).

- Files: `assistant_api/graph/outline.py`; `tests/test_graph_compose.py` (first half).
- Tests first: paragraph order is opening, threads in sibling order, closing, with `p_greeting`
  and `p_signoff` outside the count; every label in the 2.5 table from a helper graph that has one
  of each case; a top-level point set to `sentence` joins the opening and the paragraph count
  drops by one; unconfirmed, omitted and unplaced nodes are in no paragraph; a node style
  overrides the document style for its paragraph only; `count_words("[missing: cost of delay].")`
  is 4; `planned_words` equals the word count of the joined `plain_sentence` outputs;
  `outline_to_content_plan` yields a `ContentPlan` that validates, with sentence and word bounds
  clamped to `ParagraphPlan`'s limits.
- Notes: the fingerprint of a paragraph is computed here (3.5): it covers the owner's text, the
  units in order with their text, role and quote span hash, the placeholders, the effective
  style, and the document fields (`doc_type`, `reader`, `person`, `brief`, `target_words`). It
  does not cover paragraph position or the "of N" label (D-13).

Done when: `pt services/assistant-api/tests/test_graph_compose.py -q` passes for the outline
tests.

### S7. Brief, plain writer, validator

Goal: `compose.py`: `build_brief`, `PlainComposer`, `validate_composed` (3.3).

- Files: `assistant_api/graph/compose.py`; `tests/test_graph_compose.py` (second half).
- Tests first: the brief for the helper graph lists every paragraph that needs writing, with its
  units, allowed evidence, placeholders and style, and contains no source text beyond the quoted
  spans; the plain writer returns one sentence per written unit, adds a full stop only when the
  text has no closing punctuation, puts a placeholder before the closing punctuation, links an
  evidence sentence to itself; its output passes the validator; the validator rejects, one test
  each, every error code in 3.3 (`unknown_paragraph`, `unknown_unit`, `unit_missing`,
  `unit_order`, `link_not_connected`, `phrase_not_found`, `number_not_backed`,
  `placeholder_missing`, `placeholder_unexpected`, `unit_not_written`, `sentence_malformed`) and
  warns on `sentence_count_out_of_range` and `sentence_out_of_range`.
- Notes: `Composer` is a protocol; `PlainComposer.compose` is `async` so the model writer can
  share the call site. `number_not_backed` compares number tokens of a sentence with the tokens
  of its unit's text, its linked evidence text and their quotes.

Done when: `pt services/assistant-api/tests/test_graph_compose.py -q` passes in full.

### S8. Draft: assemble, status, update, trace

Goal: `draft.py`: `assemble`, `draft_status`, `regenerate`, `reconcile`, `edited_by_hand`,
`trace_sentence`, `trace_node` (3.4 to 3.6).

- Files: `assistant_api/graph/draft.py`; `tests/test_graph_draft.py`.
- Tests first: after `assemble`, for every paragraph and every sentence,
  `text[char_start:char_end]` equals its text, and every link phrase's selector slices to the
  phrase; sentences are joined by one space and paragraphs by a blank line; `draft_status` is
  `none` with no draft, `in_sync` after writing, `out_of_date` after an edit to a written unit,
  `reordered` after a sibling move, and a paragraph is `new` or `removed` when its owner appears
  or goes; `regenerate(scope="stale")` returns the kept paragraphs as the same strings and does
  not call the composer for them (assert with a counting composer); a composer that returns a
  paragraph failing validation leaves that paragraph's old text in place, lists it in `rejected`,
  and it stays stale; `changed`, `kept` and `removed` never contain `p_greeting` or `p_signoff`;
  `trace_sentence` by id and by a text fragment; a fragment that matches two sentences is an
  error that names both; the honest-trace texts of 3.6 for a stated detail, a bare point, a fixed
  line; `reconcile` after the text is changed outside the graph marks `link_lost` on sentences
  whose selector no longer resolves and `manual` on the edited paragraph, a `"stale"` update
  rejects it with `edited_by_hand`, and the next `regenerate` with its id clears it; the draft
  findings (`length_under`, `length_over`, `sentence_out_of_range`, `link_lost`) and the outline
  findings (`over_budget`, `too_many_paragraphs`); a change to the brief, person, target length or
  reader makes every body paragraph stale and a greeting change touches only `p_greeting`.
- Notes: the draft functions take `(graph, draft)`, not the session (S9's service wraps them).
  `regenerate` returns a new `GraphDraft` and a `DraftUpdate`; it does not save. The previous text
  is kept in `GraphDraft.previous` for "Show changes".

Done when: `pt services/assistant-api/tests/test_graph_draft.py -q` passes.

### S9. Session, service, views, contracts

Goal: the graph is stored in the session, safely, and one module is the only way in.

- Files: `assistant_api/models.py` (two optional fields), `assistant_api/main.py` (`PUT` only),
  `assistant_api/graph/service.py`, `assistant_api/graph/views.py`, `scripts/export_contracts.py`,
  `packages/contracts` (regenerated plus hand-written TypeScript mirrors where the package has
  them), `tests/test_api.py` (one test added), `tests/test_graph_service.py`.
- Tests first:
  - `test_session_put_preserves_graph_and_draft_map`: a `PUT` whose body has no graph, or a
    different graph, leaves the stored `graph` and `graph_draft` as they were; a `PUT` that
    changes `source_markdown` on a graph session triggers `reconcile`.
  - A session JSON written before this change loads, with both fields `None`.
  - `service.create_graph` stores version 1 with a draft in step (3.1); `change_graph` goes
    through `SessionStore.update_session`, so two changes with the same `expected_version` from
    two threads give one success and one `version_conflict`; `update_draft` sets
    `source_markdown`, a new `revision_id`, clears `annotations` and marks pending rewrite
    suggestions as the existing `PUT` does; `load_board` returns a `BoardView` whose `labels`,
    `status` and `support` agree with the helper graph.
  - `python3 scripts/export_contracts.py --check` fails before `npm run contracts` and passes
    after.
- Notes: `service.py` is the only module the server and any future route import. It takes a
  `SessionStore` and a `Composer`. `views.py` builds `GraphSummary` and `BoardView` (4.4) and
  nothing else.

Done when: `pt services/assistant-api/tests/test_api.py services/assistant-api/tests/test_graph_service.py -q`
passes, the contract check passes, and `npm run typecheck` passes.

### S10. The email fixture and its demo test

Goal: prove part 6.3 on the service, before any server exists.

- Files: `services/assistant-api/writing_graph_mcp/__init__.py` (empty) and
  `writing_graph_mcp/fixtures/email_atlas.json` (6.2); `tests/test_graph_demo.py`.
- Tests first: `test_email_e1`, `test_email_e2_one_paragraph_rewritten`,
  `test_email_reorder_keeps_strings`, `test_email_e3_missing_support_fixed`. Each asserts the
  paragraph strings, the offsets table, body words, sentence word counts, version, `changed` and
  `kept`, the findings table, the `planned_words` before the update, and the trace fields, exactly
  as printed in 6.3. Add `test_invented_quote_is_unconfirmed` and
  `test_ambiguous_quote_is_refused` on this fixture.
- Notes: the fixture's `"text"` must equal the constant in `tests/fixtures_text.py`; a test
  asserts it, so the JSON cannot drift from the hashes in 6.1.
- Now that a fixture exists, add the rows of the 6.5 layer 1 table that are worded in terms of
  it: the fixture passes `validate_graph` (`test_graph_rules.py`), the E1 and E3 finding tables
  (`test_graph_findings.py`), the email outline and its "becomes" labels
  (`test_graph_compose.py`), and the fingerprint and status rows (`test_graph_draft.py`).

Done when: `pt services/assistant-api/tests/test_graph_demo.py -q` passes.

### S10A. Version history on the service

Goal: every saved state of the graph and the draft is kept, and any one can be compared,
restored or named (8.4). It comes after S10 because its tests use the email fixture.

- Files: `assistant_api/models.py` (`history_seq: int = 0` on `WritingSession`),
  `assistant_api/main.py` (the S9 `PUT` guard also keeps `history_seq`),
  `assistant_api/graph/history.py`, `assistant_api/graph/service.py` (`history`, `restore`,
  `name_version`; every function that writes `graph` or `graph_draft` now appends a checkpoint),
  contracts regenerated, `tests/test_graph_history.py`, one test added to `tests/test_api.py`.
- Tests first: the `test_graph_history.py` row of 8.7, in full. In `test_api.py`: a `PUT` keeps
  the stored `history_seq`, and a `PUT` that changes `source_markdown` on a graph session appends
  one checkpoint with cause `draft` and channel `web`.
- Notes: the file is `store.path.parent / "history" / f"{session_id}.jsonl"`. A session id
  becomes part of a path only if it matches `^wg_[A-Za-z0-9_-]{22}$`, the form graph sessions are
  given (`secrets.token_urlsafe(16)`, 4.3); anything else is `unknown_session`. The append happens inside the `update_session` mutator, where the
  store holds its lock: write the line, flush, `fsync`, then return the session with
  `history_seq` set, and the store writes it. `compare` and `describe_checkpoint` are pure and do
  not import `service.py`.

Done when:
`pt services/assistant-api/tests/test_graph_history.py services/assistant-api/tests/test_graph_service.py services/assistant-api/tests/test_api.py -q`
passes, and the contract check passes.

### S10B. "Copy with sources" and source use

Goal: the draft can leave with its sources attached, and each source says where it is used
(8.5).

- Files: `assistant_api/graph/sources.py`, `assistant_api/graph/views.py` (`source_use`),
  `assistant_api/graph/service.py` (`get` with `include=["draft_with_sources"]`), contracts
  regenerated, `tests/test_graph_sources.py`.
- Tests first: the `test_graph_sources.py` row of 8.7.
- Notes: numbers are given in one pass over the sentence map (3.4), in document order.

Done when: `pt services/assistant-api/tests/test_graph_sources.py -q` passes and the contract
check passes.

**Gate 1.** `pt services/assistant-api/tests -q` (every Python file so far), then
`bash scripts/verify.sh`. Commit, push the branch.

## 7.4 Stage two: the loop (S11 to S14)

The smallest build of 4.10: five tools, the plain writer, the email fixture, and a board on which
the E2 loop can be done by hand and by Playwright. Nothing from 4.10's right-hand column is
started in this stage.

### S11. The MCP server

Goal: `writing_graph_mcp` serves `create_writing_graph`, `open_writing_graph`, `board_load`,
`board_edit` and `update_draft` over Streamable HTTP, plus the board resource and the plain
routes (4.2, 4.4, 4.5).

- Files: `writing_graph_mcp/settings.py`, `server.py`, `cli.py`, `instructions.py`;
  `pyproject.toml` (the `plugin` extra, `mcp` in `dev`, the `writing-graph-mcp` script, explicit
  package discovery); `tests/test_mcp_server.py`.
- Tests first (6.5, layer 2), limited to the five tools: `tools/list` names and metadata;
  annotation hints; output schemas; `create_writing_graph` with the email fixture returns a
  summary whose text content is the sentence form of 4.4; the E2 loop over the wire;
  `unknown_session`; `version_conflict`; `confirm` accepted by `board_edit`; a foreign `Host` is
  refused with 421; `/health`; `/dev/seed` and `/dev/widget` answer only when `WRITING_GRAPH_DEV`
  is set; the challenge route answers only when the token is set; **one assertion that
  `initialize` returns the instructions text**, which settles the unprobed row of 4.13 (if it
  fails, move the rules into the tool descriptions and correct 4.7 and 4.13).
- The resource test: skipped with a reason when `static/board.html` is absent, unless
  `WRITING_GRAPH_REQUIRE_BOARD=1`, in which case absence is a failure. S12 sets that variable in
  `verify:plugin`. The whole file starts with `pytest.importorskip("mcp")`, and the same variable
  turns a missing `mcp` into a failure too.
- Notes: build on the three probes of 4.3; they are the known-good shapes. The server is its own
  ASGI app; nothing is mounted. Tests only `POST /mcp`. Tool functions are thin: parse, call
  `service`, build the result. Errors are raised as `ToolError("<code>: <message>")`. One log line
  per call (4.12), with no node, source or draft text.
- Check `pip install -e "services/assistant-api[plugin]"` once in a throwaway virtual environment,
  to settle the unverified packaging note of 1.5. The tests do not depend on it.

Done when: `pt services/assistant-api/tests/test_mcp_server.py -q` passes with only the resource
test skipped, and `WRITING_GRAPH_DEV=1 python3 -m writing_graph_mcp.cli --port 8811` (as a
`systemd-run --user` unit; the board is not built until S12, so without the variable the CLI refuses
to start) answers `curl -s 127.0.0.1:8811/health`.

### S12. The widget workspace

Goal: a board file that loads on the dev page and draws the inline card for the email fixture;
the build and check machinery every later step uses.

- Files: `apps/chatgpt-widget/` as laid out in 5.12 (`package.json`, `tsconfig.json`,
  `build.mjs`, `src/main.tsx`, `tokens.css`, `copy.ts`, `bridge/index.ts`, `bridge/dev.ts`,
  `bridge/mcpApps.ts` with `ready`, `onToolResult` and `callTool` only, `state/`, `lib/`, and the
  `InlineCard` component with its `SupportMap` and `LengthBar`); root `package.json` (workspace,
  `build:widget`, `dev:mcp`, `verify:plugin`); `.gitignore`; `scripts/check-contrast.py`;
  `scripts/check-widget.py`.
- Tests first:
  - vitest: `lib/offsets.test.ts` (code-point slicing with an emoji and an accented letter before
    the span), `lib/contrast.test.ts` (known pairs: black on white is 21), `lib/codes.test.ts`
    (`"Error executing tool board_edit: version_conflict: expected 1, current 2"` yields
    `version_conflict`), `state/reducer.test.ts` (a `BoardView` replaces the view and clears
    `pending`), `viz/marks.test.ts` (support marks for have 2, open 0, want 1 to 3 are two filled;
    have 0, open 0 is one ring; have 1, open 1 is one filled and one dashed).
  - `scripts/check-contrast.py` passes on `tokens.css` (5.5).
  - `scripts/check-widget.py`, first version: seed the email fixture, open the dev page at 640 px
    wide in light and dark, assert with `text_content()` the title, the three point rows, "nothing
    yet", "83 words", "1 point has nothing behind it. 2 details are missing.", and the two
    actions "Open editor" and "Copy draft". Two screenshots.
- `verify:plugin` is, in order: workspace typecheck, `vitest run`, `build:widget`,
  `scripts/check-contrast.py`, `WRITING_GRAPH_REQUIRE_BOARD=1 pt` on the graph and server test
  files, `scripts/check-widget.py`. It stops at the first failure.
- Notes: tokens first, then the card; every colour, size and radius comes from a token (5.5). The
  build prints the size of `board.html`. Set the budget after S17, not now.
- First contact, strongly advised if a tunnel is to hand (D-5): rungs 3 and 4 of 4.9, then rung 5
  for one question only: does ChatGPT draw the card for `open_writing_graph`? It is the largest
  unknown in the plan and it is cheaper to learn now than at S19. Write the answer into 4.13.

Done when: `npm run verify:plugin` passes and the two screenshots have been opened and looked at.

### S13. The board

Goal: the full-screen structure pane, with the edits the loop needs.

- Files: `components/` for `AppShell`, `TopBar`, `Spine`, `MainPointRow`, `PointRow`,
  `EvidenceChip`, `GapSocket`, `AskRow`, `Gutter` (read-only for now), `RowMenu` ("Move up",
  "Move down", "Remove"), `InlineEditor`, `ErrorBanner`, `Toast`; `state/actions.ts`
  (`edit`, each resolving to a `BoardView`); `board.css`.
- Tests first: `state/selectors.test.ts` (`threadOf`, `sentencesForNode`, `nodeForSentence` on the
  email `BoardView`, saved once from the server as a JSON test fixture); `state/reducer.test.ts`
  (an optimistic edit is shown, then replaced by the server's view; a `version_conflict` reloads
  and keeps the unsent text). Extend `check-widget.py` at 1280 by 800: three thread rails; the
  gutter labels "Opening paragraph", "Paragraph 2 of 5", "Closing paragraph"; chips read "From
  Cutover notes"; sockets "cost of delay" and "deadline"; editing A1's text and pressing Enter
  shows the new text and the paragraph's out-of-date mark; typing into the deadline socket turns
  it into a chip marked "You said this".
- Notes: the row menu and keyboard moves are the only way to move things until S20. Focus returns
  to the edited element by node id (5.11). Layout is the CSS grid of 5.6; nothing is measured in
  script.

Done when: `npm run verify:plugin` passes and the 1280 by 800 screenshots, light and dark, have
been looked at against the wireframe in 5.6.

### S14. Draft pane, update, trace

Goal: the E2 loop on screen.

- Files: `components/` for `DraftPane`, `DraftParagraph`, `Sentence`, `PlaceholderPill`,
  `UpdateButton`, `TraceLine`, `TracePanel`, `SourcesDrawer` (read-only: the source with the
  quoted span highlighted); `state/actions.ts` (`updateDraft`: call `update_draft`, then
  `board_load`, and keep `update.changed` for the tint and the toast); `draft.css`.
- Tests first: `selectors.test.ts` (the trace for the A1 sentence is built from the `BoardView`
  alone: point, evidence, source label, locator, the before and after context; no tool call).
  `check-widget.py` gains step 5 of 5.13 in full, and layout stillness (step 7).
- Notes: the trace is drawn from data the board already holds; `trace_sentence` is the model's
  tool (S15). Every sentence is selectable by mouse and keyboard (a `span role="button"`, see 5.11). The thread colour is the only colour that crosses the
  two panes. The primary button keeps its width through all of its labels (5.7).

Done when: `npm run verify:plugin` passes; the behaviour assertions of 5.13 step 5 pass; the
screenshots show an underline under each evidence-backed phrase in its thread's colour.

**Gate 2.** The loop of 4.10 works on the dev page. Commit, push. This is the first demonstrable
state: rehearse the first minute of 6.7 on it.

## 7.5 Stage three: both demos, whole board (S15 to S17)

### S15. The other eight tools, and ChatGPT as writer

Goal: everything the model needs after creation: `add_to_writing_graph`, `change_writing_graph`,
`get_writing_graph`, `trace_sentence`, `submit_draft`, and the three history tools of 8.4
(`get_writing_graph_history`, `restore_writing_graph`, `name_writing_graph_version`). Also the
`mode` argument of `open_writing_graph` and `include=["draft_with_sources"]` (8.3, 8.5).

- Files: `writing_graph_mcp/server.py`; `assistant_api/graph/service.py` (`submit_draft`);
  `tests/test_mcp_server.py`.
- Tests first: the rest of 6.5 layer 2 and the server checks of 8.7. In particular: `tools/list`
  has exactly thirteen tools;
  `add_to_writing_graph` refuses an `edit` (schema) and `change_writing_graph` refuses a
  `confirm`; the invented-quote case; `get_writing_graph` with `include=["brief"]` returns the
  paragraphs that need writing and no full source text; `submit_draft` accepts a clean rewrite of
  paragraph 2 with `writer == "host"`, rejects one that adds "12" with `number_not_backed` and
  leaves the stored text unchanged, and refuses a paragraph that is up to date and not plain;
  `trace_sentence` by text.
- Notes: the three changing tools share one implementation and differ in the union of operations
  their schema allows and in their annotations (4.4, D-6).

Done when: `pt services/assistant-api/tests/test_mcp_server.py -q` passes with thirteen tools.

### S16. The cover letter

Goal: part 6.4, on the service and on the board.

- Files: `writing_graph_mcp/fixtures/cover_letter_halden.json`; `tests/test_graph_demo.py`
  (`test_cover_letter_c1`, `test_cover_letter_c2_requirement_answered`,
  `test_cover_letter_c3_long_sentence_hint`); `components/` for `RequirementLane`,
  `RequirementRow`, `SuggestionSocket` ("Confirm", "Remove"), and "Move under…" in `RowMenu`.
  The suggestion socket is the suggestion variant of `EvidenceChip`, not a separate file.
- Tests first: the three demo tests, asserting 6.4 exactly, including that after step 1 of C2
  paragraph A is not out of date. `check-widget.py`: the cover-letter assertions of 6.5 layer 3;
  and at 1280 by 800, "+ Add a point" on R3's row, typing the C2 sentence, "Move under…" on the
  mentoring chip, "Remove" on the suggestion, "Update draft", then R3's row reads "Answered in
  paragraph 4" and the draft's fourth paragraph equals the C2 string.
- Notes: the requirement lane exists only when the graph has requirements; the email layout must
  not shift by a pixel because of it (compare the S14 screenshots).
- As in S10, add the cover letter's rows of the 6.5 layer 1 table to `test_graph_rules.py`,
  `test_graph_findings.py` (C1, C2, C3) and `test_graph_compose.py`.

Done when: `pt services/assistant-api/tests/test_graph_demo.py -q` passes with seven tests or
more, and `npm run verify:plugin` passes.

### S17. The rest of the board

Goal: every component and interaction of 5.7 and 5.8 except dragging; the three data marks
complete; the three layouts.

- Files: `SourcesDrawer` (select text, "Quote from a source"), `StyleSheet`, `GutterPopover`
  (role, length, note), `UnconnectedTray`, `DiffView` ("Show changes"), `RhythmStrip`, `LengthBar`
  with the planned tick, `SupportMap` in rows, the medium and narrow layouts, the help text with
  the limits of 6.8; `viz.css`; `lib/diff.ts`.
- Tests first: `lib/diff.test.ts` (the E1 to E2 change of paragraph 2 is one removed run and one
  added run); `viz/marks.test.ts` (rhythm bars for the E1 sentence lengths, with none hollow; for
  C3, the fifth hollow; the length bar's tick is absent when planned equals current);
  `lib/offsets.test.ts` (a DOM selection in the source maps to `chars:333-388`).
  `check-widget.py`, complete: sixteen screenshots; E3 by hand of Playwright (select the support
  sentence in Sources, quote it under C, fill the deadline, read "81 words, 105 after update",
  update, read the E3 strings and "1 detail is missing."); the style sheet changes the target to
  60 to 100 and the bar reads "105 words, 5 over"; at 390 px the Structure / Draft switch works
  and the trace opens as a sheet.
- Notes: apply the screenshot gate honestly. Open every one of the sixteen. Marks drawn, thread
  colours matching across panes, nothing clipped, dark theme legible, no layout jump between
  states. Now set the size budget for `board.html` at 15% above the measured size.

Done when: `npm run verify:plugin` passes and the sixteen screenshots have been looked at.

### S17A. Map and Document modes

Goal: the same board in three drawings, so the owner can choose one in ChatGPT (8.3).

- Files: `apps/chatgpt-widget/package.json` (`@xyflow/react`, the exact version from
  `npm view @xyflow/react version`, written into 1.5); `components/` for `ModeSwitch`, `MapView`,
  `MapNode`, `MapEdge`, `MapToolbar`, `DocumentView`, `DocumentParagraph`, `ReceiptStrip`,
  `RequirementChecklist`, `SourceList`; `lib/mapLayout.ts`; `state/reducer.ts` (`mode`,
  `mapPositions`); `bridge/dev.ts` (the `mode=` parameter); `scripts/check-widget.py`.
- Tests first: `lib/mapLayout.test.ts` and the two reducer tests of 8.7; in `check-widget.py`,
  the six Map and Document screenshots of 8.7 with their assertions, the connect-and-disconnect
  run on the map, and the stillness checks across modes.
- Notes: measure `board.html` before adding the dependency and after the step, put both sizes in
  the commit message, and set the size budget again at 15% above the new size. The map's layout
  comes only from `layoutMap`; do not add a layout library. Every map action goes through the
  same reducer actions and `board_edit` calls as the board.

Done when: vitest passes, `npm run verify:plugin` passes, and the twenty-two screenshots have been
looked at: the map draws one node per graph node and source, its edges are visible in both
themes, and Document's paragraphs equal E1.

### S17B. History panel, "Copy with sources", source use

Goal: the board shows what 8.4 and 8.5 built on the service.

- Files: `components/` for `HistoryPanel`, `VersionRow`, `CompareView`, `WordsOverTime`; the
  "History" button in `TopBar`; "Copy with sources" in `DraftPane` and `DocumentView`; source use
  in `SourcesDrawer`; `scripts/check-widget.py`.
- Tests first: in `check-widget.py`, the two History screenshots of 8.7, the restore run with its
  toast, and "Copy with sources" putting the string of `test_graph_sources.py` on the clipboard
  (read back through the page). vitest: `WordsOverTime`'s text equivalent for the E1 and E2
  checkpoints.
- Notes: the board calls the three history tools directly (they are visible to the app). After a
  restore it reloads with `board_load`, as after any change.

Done when: `npm run verify:plugin` passes and all twenty-four screenshots have been looked at.

**Gate 3.** Both demos pass on the service, over the wire and in a browser, in all three modes,
with history and sources. Commit, push.

## 7.6 Stage four: in ChatGPT (S18 to S19)

### S18. Full host bridge, skill, plugin package

Goal: everything that only matters inside a host.

- Files: `bridge/mcpApps.ts` (display mode, host context, `tellModel`, `say`, teardown),
  `bridge/openaiExtras.ts` (widget state); `plugin/writing-assistant/` with `plugin.json`,
  `mcp.json`, `skills/writing-assistant/SKILL.md`, `agents/openai.yaml` (4.7, 4.8, names per
  8.2); `tests/test_plugin_package.py`; `scripts/tunnel.sh` (8.6).
- Tests first: `test_plugin_package.py` (6.5): both JSON files parse; the interface limits; the
  default prompts' lengths; every tool named in the skill, in `agents/openai.yaml` and in
  `instructions.py` exists on the server, and every model-visible tool is named in the skill.
  vitest: `chooseBridge()` picks `dev` with a `session` parameter and `mcpApps` without; a host
  theme change swaps the token set; `tellModel` resolving to "unsupported" does not throw.
- Run rungs 3 and 4 of 4.9 (Inspector, the reference host). Note what the reference host does
  with display mode, tool calls from the board, and theme. These are not ChatGPT, but a failure
  here is a failure there.
- Notes: the names are settled (8.2): "Writing Assistant", `writing-assistant`; the tool names
  keep `…_writing_graph`. The `apps` and `author` shapes were not captured from the documentation
  (4.8 and the README): read the manifest reference again before writing them, and record what it
  says.
- The tunnel: install `cloudflared` and write `scripts/tunnel.sh` as 8.6 says. Test first:
  `scripts/tunnel.sh --dry-run up` prints two `systemd-run --user` commands, each with
  `Restart=on-failure`, and starts nothing. Then run `scripts/tunnel.sh up` for real and check
  `https://<host>/health` from outside the units.

Done when: `pt services/assistant-api/tests/test_plugin_package.py -q` passes, vitest passes, the
board runs in the reference host in all three modes, and `scripts/tunnel.sh up` has printed a
URL whose `/health` answers.

### S19. In ChatGPT

Goal: replace every "unverified" in this plan with an observation.

- Needs: the tunnel of 8.6 up (S18); a ChatGPT account with developer mode. This is the first
  step that needs the owner.
- Do: the fourteen-step script of 6.5 layer 4, both document types. Keep the server's log (4.12)
  and a screen recording.
- For each mode, write down how it looks and works inline and full screen in ChatGPT: what fits,
  what is cramped, what the host clips, how it feels to edit. The owner chooses the leading mode
  from these notes (D-2). The other two stay in the code; the demo uses the chosen one.
- Write back, in the same commit as any fix: 4.13 becomes a table of what was observed, row by
  row, with the date; 4.6's last paragraph says what a full-screen board does during a model turn;
  the skill and the tool descriptions are corrected where the model misused a tool; for each
  review prompt of 6.6, the tools that actually ran are noted, for S21.
- Expect to change things. The likely ones, each with its fallback already designed: the metadata
  keys that attach the board (4.13 row 1); app-only visibility not being honoured (the one-time
  token of row 3); the model forgetting to reopen the board (a stronger line in the skill);
  confirmation prompts on every change (merge tools, D-6).
- Any fix made here gets a test where one is possible, and `npm run verify:plugin` is run again.

Done when: every row of 4.13 says "observed" or "false, replaced by …", and the two-minute script
of 6.7 has been done once in ChatGPT without a manual workaround.

**Gate 4.** Commit, push. The plugin exists.

## 7.7 Stage five: finish (S20 to S21)

### S20. Enhancements

In this order; each is independent and each can be dropped.

1. **Accessibility pass.** Keyboard-only run of both demos; a screen-reader run of the email
   demo; 200% zoom; reduced motion. Fix what fails. Add the keyboard run to `check-widget.py`.
2. **The server's model writer** (`OpenAIComposer`, 3.3), if D-1 says so. Test first:
   `tests/test_openai_composer.py` with the existing `install_fake_httpx` and
   `assert_strict_schema_subset`: the request shape, one retry on a validator rejection, then the
   plain fallback with the issue `composer_fell_back`. `update_draft`'s `openWorldHint` becomes
   true when this writer is configured (4.4).
3. **Dragging** (5.8): pointer events on rows and chips, the same `move` operations as the row
   menu, a drop indicator, no new dependency. `check-widget.py` drags B above A and asserts
   "Paragraph order changed".
4. **A graph page in the web app** is decision D-8 and is not part of this plan.

Done when: each item taken has its test passing and `npm run verify:plugin` passes.

### S21. Submission

- Decide D-9 (where it runs, what it stores, sign-in) and D-12 (how it is described). A public
  listing needs a stable HTTPS address, domain verification through the challenge route, and
  answers to the retention and deletion questions of 4.11. A hackathon demo over a tunnel with
  synthetic material needs none of that.
- Write `longDescription`; correct the review cases of 6.6 from the S19 notes and paste them;
  record the demo of 6.7; fill `demo_recording_url`.
- Re-read the submission rules as published at that time; the pages not read are listed in the
  README.
- `bash scripts/verify.sh` once on the final commit. Merge `wip/writing-graph-plugin` into
  `master` and push.

Done when: the full gate passes on the merged commit and the package validates against the
manifest reference.

## 7.8 If there is one day

The hackathon is one day, 9:00 to 19:00. Two cases, depending on the organisers' answer about
code written beforehand (README, "Questions for the organisers").

**Earlier work is allowed, and S18 is done beforehand** (the builder's goal, `GOAL.md`). The
day starts at S19:

| Time | Work |
|---|---|
| 9:00 | `scripts/tunnel.sh up`; paste the URL into ChatGPT. |
| 9:15 to 12:00 | S19 on the email, then the cover letter, in all three modes. Fix what ChatGPT does differently. |
| 12:00 | The owner picks the leading mode (D-2). |
| 12:00 to 16:00 | Fixes in the chosen mode only; the history and "Copy with sources" steps of the script. |
| 16:00 to 17:30 | Rehearse 6.7 in ChatGPT twice. Record it once as a fallback for a bad network. |
| 17:30 to 19:00 | Slack. Do not start anything. |

**Earlier work is allowed, but only gate 2 is done.** Arrive with first contact made (S12), if
possible. On the day:

| Time | Work |
|---|---|
| 9:00 to 10:30 | S15: the other tools and `submit_draft`. |
| 10:30 to 12:30 | S18 in its smallest form (full bridge, the skill) and S19 steps 1 to 8 on the email. Fix what ChatGPT does differently. |
| 12:30 to 15:00 | S16: the cover letter. |
| 15:00 to 17:00 | From S17, only what the demo touches: "Quote from a source", the planned tick, the rhythm strip. |
| 17:00 to 18:00 | Rehearse 6.7 in ChatGPT twice. Record it once as a fallback for a bad network. |
| 18:00 to 19:00 | Slack. Do not start anything. |

**Everything must be written on the day.** Then the plan is the asset, and the cut is harder:

| Time | Work | Cut |
|---|---|---|
| 9:00 to 11:30 | S2 to S10 | Email only. Board mode only; no history, no "Copy with sources". No requirements, no `confirm`, no reorder, no `reconcile`. Operations: `add_point`, `add_evidence`, `add_gap`, `edit`, `fill_gap`. Findings: `no_support`, `open_gap`. Keep quotes, versions, fingerprints, the validator's number check and E1 and E2 as tests. |
| 11:30 to 12:30 | S11 | Five tools. |
| 12:30 to 16:00 | S12 to S14 | One layout (wide). Light and dark from tokens. Spine, chips, sockets, text edit, draft pane, trace. No popovers. |
| 16:00 to 17:30 | S19 | Tunnel, connect, the E2 loop in ChatGPT. |
| 17:30 to 18:30 | Rehearse, record | |
| 18:30 to 19:00 | Slack | |

The hours are guesses. Nobody has built this yet, so there is no measured pace to plan from. Two
things can be done beforehand in either case and are not code: install and test the tunnel tool,
and confirm that developer mode and "Add custom MCP server" are available on the account that
will be used.

## 7.9 Decisions that block a step

| Decision | Blocks | Default if nobody decides |
|---|---|---|
| D-5 tunnel tool | S12 first contact, S19 | Settled 2026-12-08: `cloudflared` quick tunnel (8.6) |
| D-10 names | S18 (`plugin.json`) | Settled 2026-12-08: "Writing Assistant", `writing-assistant` (8.2) |
| D-2 which mode leads | The demo after S19 | Board. All three are built (8.3); the owner chooses after seeing them in ChatGPT |
| D-1 who writes first | S20 item 2 | plain, then ChatGPT, then the server's writer |
| D-6 tool split | S19 (may merge tools) | three changing tools |
| D-9 storage and sign-in | S21, any public address | no public deployment |
| D-12 positioning | S21 (listing text, pitch) | "an editable argument behind every email and cover letter" |

The full list, D-1 to D-14, with the options and the reasoning, is in the README.
