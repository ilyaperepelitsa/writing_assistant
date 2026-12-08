# Handover: Writing Assistant graph plugin

Branch `wip/writing-graph-plugin`. This file is filled in as the steps of GOAL.md land; the final
version records the tunnel and server commands, the gate results, the size of `board.html`, every
plan error with its fix, and what S19 needs from the owner.

## Progress

| Step | Commit | Check | Result |
|---|---|---|---|
| S0 | (baseline, no commit) | `bash scripts/verify.sh` | exit 0, 87 s; vitest 3 passed, pytest 15 passed |
| S1 | a4733b7 | `pt tests/test_primitives.py`, `export_contracts.py --check` | 16 passed; contracts exit 0 |
| S2 | eb9fe92 | `pt services/assistant-api/tests -q`, `export_contracts.py --check` | 57 passed (41 in `test_graph_rules.py`); contracts exit 0 |
| S3 | cc65b9e | `pt services/assistant-api/tests -q` | 92 passed (35 in `test_graph_evidence.py`, incl. the 6.1 length and hash test) |
| S4 | 6502ad9 | `pt services/assistant-api/tests -q` | 133 passed (41 in `test_graph_ops.py`, incl. a failing set leaving the input equal to its deep copy) |
| S5 | 84f27cf | `pt services/assistant-api/tests/test_graph_findings.py -q`, then the full suite | 21 passed; full suite 154 passed |
| S6 | ad69386 | `pt services/assistant-api/tests/test_graph_compose.py -q`, then the full suite | 12 passed (E1-shaped outline: 12, 33, 24, 6, 8 = 83 planned words); full suite 166 passed |
| S7 | 5461c96 | `pt services/assistant-api/tests/test_graph_compose.py -q`, then the full suite | 33 passed (each of the 11 validator error codes rejects its paragraph alone; both warnings); full suite 187 passed |
| S8 | d460452 | `pt services/assistant-api/tests/test_graph_draft.py -q`, then the full suite and `ruff check` | 25 passed (E1 draft 516 characters, 83 body words; E2 rewrites one paragraph to 506 characters with the composer called once for it; reconcile, trace and the five draft and outline findings); full suite 212 passed; ruff clean. Two deliberate breakages (drop `person` from the fingerprint; never mark a hand edit `manual`) each failed the expected tests |
| S9 | 0098c65 | `pt services/assistant-api/tests/test_api.py services/assistant-api/tests/test_graph_service.py -q`, the full suite, `export_contracts.py --check` before and after `npm run contracts`, `npm run typecheck`, `bash scripts/verify.sh` | 21 passed (two threads with one `expected_version`: one success, one `version_conflict`; a 21-change create stored as version 1); full suite 224 passed; contracts exit 1 (stale) then 0; typecheck exit 0; verify.sh exit 0, about 2 min (vitest 3, pytest 224, packaged smoke passed) |
| S10 | 7e50246 | `pt services/assistant-api/tests/test_graph_demo.py services/assistant-api/tests/test_graph_draft.py -q`, then the full suite and `ruff check` | red first: 4 failed (no `service.trace_sentence`; the A1 sentence traced to the evidence node, not point A); then 32 passed. Demo: 7 tests on `writing_graph_mcp/fixtures/email_atlas.json` (E1, E2, reorder, E3, invented and ambiguous quotes, fixture text equals 6.1). Layer-1 fixture rows added to the rules, findings and compose files. Full suite 234 passed, 0 skipped; ruff clean. Code fix, not a plan error: a sentence written from evidence now traces to the point it backs (3.6 table, 6.3 E2); `service.trace_sentence` and `service.trace_node` added so the server needs only `service.py` |
| S10A | 122ceb0 | `pt services/assistant-api/tests/test_graph_history.py services/assistant-api/tests/test_graph_service.py services/assistant-api/tests/test_api.py -q`, `export_contracts.py --check` after `npm run contracts`, then the full suite and `ruff check` | red first: `test_graph_history.py` failed to collect (no `assistant_api.graph.history`) and `test_api.py` 1 failed, 10 passed (the new `PUT` history test); then 34 passed. 11 history tests: checkpoints 1 to 4 with their summaries, rejected sets add none, the E1 to E2 compare with the exact 12 word runs, restore and restore-the-restore, sources restored, `already_current`, `unknown_checkpoint` and `version_conflict`, labels, an orphan line, a pre-history session, the session-id path guard. Contracts exit 0; full suite 247 passed, 0 skipped; ruff clean |
| S10B | a549654 | `pt services/assistant-api/tests/test_graph_sources.py -q`, `export_contracts.py --check` after `npm run contracts`, then the full suite and `ruff check` | red first: collection error (no `assistant_api.graph.sources`); then 7 passed. E1 copy numbers the three Cutover-notes quotes [1], [2], [3] in document order, each listed quote equals `source.text[char_start:char_end]`, stripping the numbers and the block gives `draft.text`; a reused quote keeps its number (`[1][3]`, `[2][1]`); after E2 and E3 the deadline filled on the board is listed as `[5] Stated by the writer, no source`; a create without evidence has no block; `source_use` gives Cutover notes 3 quotes in "Paragraph 2 of 5" and "Paragraph 3 of 5" and a new source 0 quotes; `service.get` fills only the parts `include` names (graph without source texts, brief = paragraphs out of date or in plain wording, via `draft.needs_writing`), `invalid_include` for anything else. Contracts exit 0 (adds `GraphRead`, `SourceUse`); full suite 254 passed, 0 skipped; ruff clean |
| Gate 1 | a549654 (pushed) | `bash scripts/verify.sh` | exit 0; vitest 3 passed, pytest 254 passed, 0 skipped, both Next builds compiled, packaged runtime smoke passed; branch `wip/writing-graph-plugin` pushed with upstream set |
| S11 | 542f70f | `pt services/assistant-api/tests/test_mcp_server.py -q`, the full suite, `ruff check`, `export_contracts.py --check`; `writing-graph-mcp --port 8811` as a systemd user unit | red first: collection error (no `writing_graph_mcp.server`); then 16 passed, 1 skipped (the board resource read, which needs S12's board.html). `tools/list` gives exactly the five tools with the 4.4 annotations, `_meta` and an output schema each; create takes the payload's fields at the top level; the text content of create is the 4.4 sentence; the E2 loop over the wire gives `changed` 1, `kept` 4 and the E2 text; `unknown_session`, `version_conflict: expected 5, current 1`, `confirm` on the board channel, a foreign Host refused with 421, `/health`, the dev routes 404 without `WRITING_GRAPH_DEV`, the challenge route 404 without a token, `initialize` returns the instructions, one log line per call with no text. Full suite 270 passed, 1 skipped; contracts exit 0 (views unchanged); ruff clean. `curl 127.0.0.1:8811/health` answered `{"ok":true,"version":"0.1.0"}` from the CLI run as a systemd user unit (1 GiB memory and swap cap), then stopped. Packaging: `pip install --no-deps -e` in a throwaway venv installs both console scripts and lists the `plugin` extra; dependency resolution itself was not exercised (no network install) |
| S12 | 0d4d67e | `npm run verify:plugin` (exit 0): widget `tsc --noEmit`; vitest 10 files, 63 tests; `build:widget`; `scripts/check-contrast.py`; `WRITING_GRAPH_REQUIRE_BOARD=1` pytest on `test_graph_*.py` and `test_mcp_server.py`; `scripts/check-widget.py` | red first: the vitest set failed on missing modules, then 63 passed; `tsc` exit 0 against the real ext-apps 2.0.4 types. `board.html` is 661144 bytes (645.6 KiB, plain ext-apps entry with client and core 2.5.0, zod 4; budget is provisional at 1,500,000 and set for real after S17). Contrast: 32 pairs, all at or above 4.5 (3 for the socket) and equal to the plan after plan error 16. Server and graph tests 253 passed, 0 skipped: the S11 board resource read no longer skips. check-widget: 54 checks over three runs (light 640, dark 640, light 360), text asserted with `text_content()`, no console error, failed request or sideways scroll, every button at least 44 px; the three screenshots in `.data/screenshots/` were opened and looked at: title, reader line, main point, three rows with rails 1 to 3 in blue, orange and green, support marks and words (2 pieces; 1 piece, 1 missing; nothing yet in the danger colour), the ask row with 1 missing, the length bar (83 words, aiming for 80 to 140), the findings line, the Open editor pill and Copy draft. At 360 px the words drop under the text and the rail spans both lines. Deferred: the `data-wg-safe` guard (05 5.5) belongs to S13 with the board. First contact in ChatGPT not yet tried (no tunnel). |
| S13 | b898925 | `npm run verify:plugin` (exit 0): widget `tsc --noEmit`; vitest 11 files, 112 tests; `build:widget`; `scripts/check-contrast.py`; `WRITING_GRAPH_REQUIRE_BOARD=1` pytest; `scripts/check-widget.py` | red first for the selectors and the safe guard: `selectors.test.ts` failed on the missing `spine` and `safe.test.ts` on the missing module (the `basis` field on a chip was added together with its assertions, so it has no separate red run); `addSupport` shared the point's own key for busy state, errors and unsent words, two tests failed, fixed with `supportKey`. Then 112 passed (state layer: 63). `board.html` 694659 bytes (678.4 KiB, up 33 KiB from S12). Contrast 32 pairs OK; server and graph tests 253 passed, 0 skipped. check-widget: 195 checks over ten runs (inline 640 light and dark, 360; full screen 1280 by 800 light and dark, 1000, 390; the safe guard), text asserted with `text_content()`, no console error, failed request, sideways scroll or control under 44 px. At 1280 by 800 it asserts: three thread rails in three colours (and none on the main point or the ask); gutter labels Opening paragraph, Paragraph 2 of 5, Paragraph 3 of 5, Paragraph 4 of 5, Closing paragraph; at least two chips reading "From Cutover notes"; sockets "cost of delay" and "deadline"; "Because" beside "You say" and the draft pane beside the board, at least 380 px wide. Then on a fresh session: editing A1 and pressing Enter shows the new text, the out-of-date mark (labelled "Changed since the draft was written") and returns focus to that text; an empty edit says why at its field; typing into the deadline socket makes a chip marked "You said this" and the socket goes; Move down in the row menu puts A1 second and renumbers it "Paragraph 3 of 5"; Alt+ArrowUp puts it back. At 1000 "Because" is under "You say"; at 390 one pane and the Structure and Draft switch. A host that sets its background to #9A9A9A makes the board set `data-wg-safe` and draw on its own colours. The ten screenshots were opened and looked at, including the edited light and dark at 1280 by 1500: three columns as in the 5.6 wireframe, rails blue, orange and green, chips with the quote or person icon, dashed sockets, the dot before A1 and the closing paragraph after the edits. Deferred, none blocks S14: the unconnected tray (a removed point's support is not drawn until S17B or S18), the invalid-quote chip state, click-to-edit title, Style, Sources and Update draft in the top bar (S14 to S15), a browser check of sub-points (the email fixture has none), and the draft pane is a read-only stub until S14. First contact in ChatGPT not yet tried (no tunnel). |
| S14 | 9deb14a (pushed) | `npm run verify:plugin` (exit 0): widget `tsc --noEmit`; vitest 11 files, 154 tests; `build:widget`; `scripts/check-contrast.py`; `WRITING_GRAPH_REQUIRE_BOARD=1` pytest; `scripts/check-widget.py` | red first: `selectors.test.ts` failed on `threadTint is not a function`, on `gapIds` undefined and on the missing `sourceSegments`; then 154 passed (state layer 105). `board.html` 718754 bytes (701.9 KiB, up 23 KiB from S13). Contrast 32 pairs OK; server and graph tests 253 passed, 0 skipped. check-widget: 302 checks, 26 screenshots; text asserted with `text_content()`. The E2 loop of 4.10 on the dev page at 1280 by 800, light and dark: edit the "11 of 38" chip, the button reads "Update draft" with a count of 1 and paragraph 2 shows "Out of date. Update draft to rewrite this paragraph."; press it and, while the `update_draft` call is held, the button reads "Writing…", the box of the top bar, the button, the draft header and both panes do not move by a pixel, and a second press sends no second call; then paragraph 2 equals the E2 text, paragraphs 1, 3, 4 and 5 are unchanged, the toast says "Draft updated. 1 paragraph rewritten, 4 unchanged." and the count is gone. Trace: a click on the A1 sentence opens the drawer under the board with the point text, "On 4 December, 11 of 38 merchant accounts failed the reconciliation test.", "Cutover notes", "Paragraph 2 of 5" and the quoted words marked in the source; the draft pane and top bar do not move; the trace line has one stroke to the point and one to each piece of evidence, all in the paragraph rail colour; Escape closes it. Sources shows the 426-character source with 3 marks. Clicking the "deadline" pill focuses the deadline field; filling it and updating leaves only the "cost of delay" pill, paragraph 5 gets "I need your answer by Friday 18 December so we can rebook the vendor.", and there were two `update_draft` calls in all. At 1000 and 390 the drawer is inside the viewport, names the quote and the source, nothing scrolls sideways, and the trace line is drawn at 1000 and hidden at 390 (a bottom sheet). The 16 S14 screenshots were opened and looked at (draft, edited, writing, updated, trace, sources and deadline at 1280, light and dark; trace at light 1000 and 390). Found by looking: the first trace line started at the sentence and crossed the words of the paragraph; it now leaves from the paragraph's rail, level with the line the sentence begins on, with a dot at each end. Sentences are `span role="button"` (plan error 19). Deferred, none blocks S15: the reverse trace (evidence to its sentences), "Show changes" (DiffView, S17B), "Show words not in your graph", the rhythm strip, the Style popover, a margin mark per sentence (it is per paragraph), and the draft-pane sentences that wrap are several runs of one element with only the first a tab stop. First contact in ChatGPT not yet tried (no tunnel). |
| Gate 2 | 9deb14a (pushed) | `npm run verify:plugin`; the first minute of 6.7 rehearsed on the dev page in one session (card, Open editor, reword A1 and Update draft, click the 11 of 38 sentence) | verify:plugin exit 0 (counts in the S14 row); rehearsal: the card says "1 point has nothing behind it. 2 details are missing."; Open editor shows board and draft; the toast says "Draft updated. 1 paragraph rewritten, 4 unchanged." and paragraph 2 equals the E2 text; the receipt names the point, "Cutover notes", "Paragraph 2 of 5" and marks the quoted words in the source; no console error, page error or failed request. The 4 rehearsal screenshots (card, board, updated, receipt) were opened and looked at. |
| S15 | 43c307b (pushed) | `pt services/assistant-api/tests/test_mcp_server.py -q`, then the full suite, `ruff check`, `export_contracts.py --check`, `npm run verify:plugin` (exit 0) | red first: 15 of 30 tests in `test_mcp_server.py` failed on the missing eight tools and the thirteen-tool listing. Then 30 passed there (13 new or rewritten for the other eight tools); full suite 284 passed, 0 skipped; ruff clean on `assistant_api`, `tests` and `writing_graph_mcp`; contracts exit 0. `verify:plugin`: vitest 11 files, 154 tests; `board.html` 718754 bytes (701.9 KiB); contrast 32 pairs OK; server and graph tests 266 passed with the board required; check-widget 302 checks, 26 screenshots. `tools/list` has exactly thirteen tools with the 4.4 hints and meta. `add_to_writing_graph` and `change_writing_graph` share one `apply` and differ in their schema unions (`AddChange`, `EditChange`; `confirm` is in neither) and annotations. Over the wire: E2, history compare from 1 (one paragraph rewritten), restore of 1 (draft equals E1), naming; an invented quote gives `quote_not_found` and an unconfirmed node; `submit_draft` takes a clean paragraph as `writer == "host"`, rejects a paragraph that adds "12" with `number_not_backed` and leaves the stored text, revision and history unchanged, takes the good paragraph and refuses an up-to-date one. A submit that takes nothing saves nothing; one that takes something is a history entry with cause `draft` and channel `model` (the first assertion on that entry failed against `server`, so `_save_draft` now takes the channel). `instructions.py` gains the send-once-then-`update_draft` line (15 lines, the limit). |
| S16 | 39d3f5d (pushed) | `pt services/assistant-api/tests/test_graph_demo.py -q`, then the full suite, `ruff check`, `export_contracts.py --check`, `npm run verify:plugin` (exit 0) | red first: the C tests failed on the missing fixture; the selectors, actions and reducer tests failed on the missing `lane`, `moveUnderTargets`, `addPoint(raw, requirementId)` and `requirement` action. Then `test_graph_demo.py` 12 passed (7 asked for); full suite 293 passed, 0 skipped; ruff clean, touched files formatted; contracts exit 0. `verify:plugin`: vitest 11 files, 169 tests; `board.html` 726901 bytes (709.9 KiB, up 8 KiB from S15); contrast 32 pairs OK; server and graph tests 275 passed with the board required; check-widget 452 checks, 36 screenshots, text asserted with `text_content()`, no console error, failed request, sideways scroll or control under 44 px. Service, 6.4 to the letter: C1 draft is 604 characters, 99 words, B4 "I led a team of 6 engineers." unconfirmed and in no paragraph; C2 `add_point` with the C sentence addressing R3 makes it `claimed`, "Move under…" B3 under C makes R3 "Answered in paragraph 4", removing B4 and updating leaves paragraph 4 equal to "I already mentor the engineers around me. I mentored 4 junior engineers, and two were promoted to mid-level." and paragraph A is not out of date after step 1; C3 a long B1 gives `sentence_out_of_range`. The trace of a sentence now carries the requirements it answers with the job-posting quote (plan error 21). Board, at 1280 by 800 light and dark, 1000 and 390: three requirement chips with a mark labelled Answered, Answered, Not answered yet; R3's socket reads "No point answers this yet." with "Add a point"; one "Suggested by ChatGPT" socket holds the B4 sentence with Confirm and Remove; "99 words, 1 under" in the draft header and neither B4 nor the suggestion in the draft pane; the email board has no lane and does not move. The loop: press a requirement chip (`aria-pressed`, the points that answer it get `data-answers`), add the C point (R3 reads "Its point has no support yet"), "Move under…" on B3 (R3 reads "Answered in paragraph 4"), Remove twice on the suggestion (button, then confirm), Update draft (paragraph 4 equals the C2 string; the button reads "Up to date"); the top bar, the primary button, the draft header and both panes do not move by a pixel; a click on paragraph 4's first sentence opens the trace with "What the job asks for", "Job posting" and the quoted words marked. Screenshots opened and looked at: letter at light 1280 (taller than the screen so the whole board is in the picture), dark 1280, light 1000, light 390, picked, answered and trace at light and dark 1280. Found by the check: the board pane scrolled sideways at 1280 (plan error 22). Found by looking: the opening shot cut off R3 and the suggestion below the fold, so it is now 1700 px tall; the trace shot showed the wrong part of the drawer, so it scrolls the requirement block into view. Deviations: at 390 the label "Answers:" sits on a line above the requirement, not on its line (the plan says one line); `SuggestionSocket` is the suggestion variant of `EvidenceChip`, not its own file. Open, none blocks S17A: the toast overlaps the bottom of the drawer; the disabled primary button is pale; the chip editor's focus ring is crowded; the Sources button reads pressed while the drawer is open; the unconnected tray, the invalid-quote chip state, click-to-edit title and a browser check of sub-points are still deferred; text-only edits are optimistic. First contact in ChatGPT not yet tried (no tunnel). |
| S17 | 132c14b (draft header) and 5d2754d (the rest), pushed | `npm run verify:plugin` (exit 0): widget `tsc --noEmit`; vitest 15 files, 250 tests (plus `packages/ui-core`, 1 file, 3 tests); `build:widget`; `scripts/check-contrast.py`; `WRITING_GRAPH_REQUIRE_BOARD=1` pytest on `test_graph_*.py` and `test_mcp_server.py`; `scripts/check-widget.py` | red first: `actions.test.ts` failed on a Style sheet reopened after Reset while its press was still on the way (fixed with `pendingStyle`); `style.test.ts` and `styling.test.ts` failed on the missing modules; `selectors.test.ts` and `reducer.test.ts` on the missing reverse-trace fields. Then widget 250 passed; full server suite 293 passed, 0 skipped (no file under `services/` changed since that run); the verify chain's server and graph subset 275 passed; contrast 32 pairs OK; ruff clean; `export_contracts.py --check` exit 0. `board.html` 766083 bytes (748.1 KiB, up 39 KiB from S16); the budget is now 881000, 15% above that size (it was the provisional 1500000), and S17A sets it again. check-widget: 1222 checks, 82 screenshots, exit 0, text asserted with `text_content()`, no console error, failed request, sideways scroll or control under 44 px. E3 to the letter (06 6.3): C reads "Support cannot cover a 14 January cutover."; the selection of chars 333 to 388 of Cutover notes (11 words) becomes a chip "From Cutover notes" under C and the server resolves it to `chars:333-388`; the deadline answer "I need your answer by Friday 18 December so we can rebook the vendor." gives "81 words, 105 after update" (after A1 is reworded first, per E2); Update draft gives the toast "Draft updated. 2 paragraphs rewritten, 3 unchanged."; the Style sheet 80 to 140 to 60 to 100 gives "105 words, 5 over". Screenshots opened and looked at, all 46 `s17-*` files (light and dark at 1280, light at 1000 and 390 where taken): e3-planned, e3-done, quote-selected, quote, style-sheet, length, tray, role, help, chip-trace, changes, over, letter-long. Marks drawn, thread colours matching across the panes, nothing clipped, dark theme legible, no layout jump. Found by looking: the first quote shots showed the state after the quote, not the selection and its bar, so `s17-quote-selected-*` is taken first, with the selection scrolled into the middle of the drawer (it sat on the bottom edge at 800 px) and asserted inside the screen. Found by the check: popovers on a narrow pane hung past the right edge and `scrollIntoView` moved the board pane 90 px sideways at 390; the Greeting input was 36 px; both are fixed (see S17 notes). Deviation from the plan's wording, no error: the plan's `Popover` scroll became a measured translate plus a vertical scroll. Open, none blocks S17A: see the S17 notes. First contact in ChatGPT not yet tried (no tunnel). |
| S17A | 0675fca (pushed) | `npx vitest run` in `apps/chatgpt-widget`; `npx tsc --noEmit`; `npm run verify:plugin` (exit 0, counts below); `python3 scripts/check-widget.py --only modes` (140 checks, 8 screenshots) | red first: `mapLayout.test.ts` (a point's link to the main point had no thread; the source-to-quote gap), `mapSelectors.test.ts`, `reducer.test.ts` and `actions.test.ts` for the mode, `pickNode` and the connect/disconnect normalisation, `dev.test.ts` for `mode=`; the browser checks were run and failed before each fix below. Counts of the verify run: widget `tsc` clean; vitest 17 files, 320 tests; contrast 32 pairs OK; graph and server subset 275 passed; `check-widget` OK, 1362 checks, 90 screenshots (1222 and 82 before S17A). `board.html` **766,083 bytes before, 1,063,297 after** (1038.4 KiB); budget reset to 1,222,000 (15% above) |
| S17B | 4606991 (pushed) | `npx tsc --noEmit` and `npx vitest run` in `apps/chatgpt-widget`; `python3 scripts/check-widget.py --only history`; `npm run verify:plugin` (exit 0, counts below); full pytest, `ruff check`, `export_contracts.py --check` | red first: `history.test.ts` and `sourceUse.test.ts` failed with "no tests" on the missing modules, then 3 of the 21 `history.test.ts` tests failed on `groupChanges` (plan error 26); the browser checks of the History panel were run against each fix below. Counts of the final verify run: widget `tsc` clean; vitest 19 files, 367 tests; contrast 32 pairs OK; graph and server subset 275 passed with the board required; `check-widget` OK, **1810 checks, 121 screenshots** (1362 and 90 after S17A); full server suite 293 passed, 0 skipped (no file under `services/` changed in S17B); ruff clean; contracts exit 0. `board.html` **1,083,629 bytes before the last two CSS fixes, 1,083,724 after** (1058.3 KiB; 766,083 after S17, 1,063,297 after S17A); budget set to 1,246,000 (15% above the S17B size, up from 1,222,000) |
| Gate 3 | 4606991 (pushed) | `npm run verify:plugin` (exit 0, 1810 checks, 121 screenshots, `board.html` 1,083,724 bytes) | The 24 screenshots of 5.13 and 8.7 were opened and looked at on the final build. Board, 16: email and cover letter, light and dark, at inline 640 (`s12-inline-*-640`, `s12-inline-letter-*-640`), 1280, 1000 and 390 (`s13-board-*`, `s16-letter-*`). Map, 3: email light and dark at 1280, letter light at 1280 (`s17a-map-*`). Document, 3: email light and dark at 1280, light at 390 (`s17a-document-*`). History, 2: compare after E2, email light and dark at 1280 (`s17b-history-compare-*`). Also looked at, beyond the 24: Map at 390 and the connected Map (`s17a-map-email-light-390`, `s17a-map-connected-light-1280`), History compare at 390, the Sources drawer light and dark, and the earlier S12 to S17A sets. Found by looking and fixed, see plan errors 30 to 32: the cover letter's top bar at 1280, the draft header's copy pair, the History sheet at 390. Found by counting: 10 of the 16 Board cells existed (plan error 33). Seen, not fixed: see the S17B notes |
| S18 | bcb6f21 (pushed) | `pt services/assistant-api/tests/test_plugin_package.py -q` and `test_tunnel_script.py`; widget `npx tsc --noEmit` and `npx vitest run`; `python3 scripts/check-widget.py`; `npm run verify:plugin` (exit 0); the full suite with `WRITING_GRAPH_REQUIRE_BOARD=1`; `scripts/tunnel.sh up`, `/health` from outside, `down`; Inspector CLI (rung 3); the MCP Apps reference host (rung 4); `bash scripts/verify.sh` | Python 317 passed, 0 skipped (15 package tests, 9 tunnel tests); vitest 21 files, 396 tests, `tsc` clean; check-widget 1815 checks, 121 screenshots; contrast 32 pairs OK; `board.html` 1,086,221 bytes of the 1,246,000 budget; `ruff check` clean; `export_contracts.py --check` exit 0. `verify:plugin` now also runs the package and tunnel tests (plan error 43); its last run, after that change, exited 0: vitest 396, contrast 32 pairs, pytest step 299 passed (275 before), check-widget 1815 checks and 121 screenshots. Tunnel: up, `https://<host>/health` answered, down, both units inactive and the public URL then answers 530. Rungs 3 and 4 are in the S18 notes. `bash scripts/verify.sh` at bcb6f21: exit 0; widget vitest 21 files, 396 tests; `packages/ui-core` 3 tests; pytest 317 passed; both Next builds compiled; `npm run smoke:packaged` passed; `cargo check` finished. |

## S17 notes

What S17 settled that the plan left open, and what it left alone.

**Draft header and diff**
- The draft header's tick (`plannedWords`) shows only while the draft is out of date; "Show changes"
  replaces the sentence buttons with the diff, and a second press puts them back.
- The status line says why a toggle is empty ("The last update changed nothing here."); the length strip is
  one listbox with `aria-activedescendant`.

**Roles and style**
- The main point and the ask have a single role, so their popover lists one choice.
- Style presses are coalesced per node and sent one at a time. `pendingStyle(id)` hands a panel that is
  opened while a press is still on its way the values that press will leave, so a quick reopen after
  "Reset to document" does not show the old numbers (found by the check, red first in `actions.test.ts`).
- The Style sheet opens on the document's own style (the seeded email asks for 80 to 140 words).
- TopBar sits inside the `BoardContext` Provider, because its Style and Help buttons use the actions.
- Top-bar panels hang from the bar when stacked. Sheet inputs are 44 px (`.wg-sheet-field input`).

**The tray, quoting and the reverse trace**
- The tray shows roots only, with a count of what hangs from each; its menu opens upward. The gutter of a
  left-out point reads "Not in this draft".
- `selectedQuote` trims blanks and the quote's text is the passage; "Quote from a source" works in both
  orders (passage first, or point first). The server resolves the words to `chars:333-388` for E3.
- Reverse trace: a click on a surface, or "Show in the draft", sets `ui.node`. A sentence and a node are
  exclusive. Escape is a document listener. The draft scrolls to the first sentence only on a new pick. It
  does not open the drawer. A node with no sentences has no trace. Pressing a point's support lights exactly
  the sentence the point wrote, not the sentences its evidence also appears in.
- "1 detail is missing." is the inline card's findings line.

**Help and popovers**
- The Help panel carries the 6.8 limits (`HELP_COPY`). There is no product README yet, so the 6.8 limits go
  in the S18 package README too.
- `Popover` takes Escape in a capture-phase document listener. It slides itself into its pane with a
  measured `translate`, then scrolls into view vertically on open. It must never scroll a pane sideways:
  `scrollIntoView({inline: "nearest"})` moved the board pane 90 px at 390, so `within_screen` now asserts
  that nothing has a `scrollLeft`.
- While the bottom sheet is open at 859 px or less, the board pane gets `padding-bottom: 60vh` so a point's
  button can be scrolled above the sheet.

**check-widget**
- `show()` and the narrow-width pane handling; `within_screen` asserts vertical fit and no sideways
  `scrollLeft`; screenshots wait for finite CSS animations to end (`SETTLED`), after the first captures
  showed the switch and the Sources button half-faded.
- The 1.5 px hollow outline is drawn as 1 px at a device pixel ratio of 1.

**Contrast**
- `--wg-ink-3` text only ever sits on `--wg-bg` (5.1:1 light, 5.72:1 dark). On `--wg-surface-2` it would be
  4.39:1, but nothing is drawn there.

**Seen in the screenshots, not fixed** (none blocks S17A)
- The toast overlaps the bottom of the drawer and "Add a point".
- The disabled primary button is pale; the chip editor's focus ring is crowded.
- The Sources button reads pressed while the drawer is open.
- The passage list is cut off at 800 px of height; the quote bar's actions wrap at 390; the Style sheet's
  Sign-off input is clipped by the sheet's own scroll.
- `sentenceRow` slices by UTF-16 offsets where the server counts code points (no test reaches it).

**Still deferred**: the invalid-quote chip state, click-to-edit title, a browser test of sub-points, the
version-conflict banner's dismiss action, and text-only optimistic edits. First contact in ChatGPT is
untried until the S18 tunnel.

## S17A notes

What S17A settled that the plan left open, and what the check run found.

**Modes**
- One `BoardView`, three renderings. `ViewState = {mode, mapPositions}`; the mode comes from `open_writing_graph`'s
  `mode` argument (the dev page's `mode=` stands in), then the saved view state, then Board. `ui.node` (set by
  `actions.pickNode`) is the picked node in every mode, so a pick, an open trace and a pending edit carry across a
  switch; the check compares the frame boxes before and after.
- Map: up to seven columns (0 to 6), drawn by `layoutMap` (a pure function of structure; editing text never moves a
  node). A source and its quotes are `QUOTE_GAP` (136 px) apart, other columns `COL_GAP` (56 px), so the quote's
  first four words are readable on its link. Nodes are 240 px wide with three lines; the whole text, the editor,
  the remove confirmation and "Disconnect" live in the strip under the map.
- Connecting: four source handles per node (`ConnectionMode.Loose`), but only evidence, points and requirements
  can start a link (`isConnectableStart`). Pairs the rules refuse show "These two cannot be connected." and change
  nothing. Connect and disconnect go through the same actions as the board.
- Document: one column of about 68ch; each sentence is a button (`wg-text`), `[n]` references open the trace, and a
  `ReceiptStrip` sits under its own paragraph only. Below 860 px Board and Map use the Structure/Draft switch.
- Fit shows the whole map (`FIT = {padding: "4%", minZoom: 0.2}`), the toolbar is a row above the canvas so it never
  covers a node. At 390 px the fitted map is about a quarter size: it is an overview, and a pick reads in the strip.

**Library facts found in the browser** (xyflow 13.0.3)
- A numeric `fitViewOptions.padding` is not a ratio: `0.04` left no margin at all (probed in the browser). The string
  `"4%"` leaves 30 px at 1280 and 15 px at 390.
- A link drop connects only on a handle or within `connectionRadius` (20 px) of one; a drop on the card's centre did
  nothing. Fix: a card-sized `body` handle (`isConnectableStart={false}`) that is `pointer-events: none` except
  while `.wg-mapcanvas[data-connecting]` (set from `onConnectStart` and `onConnectEnd`). xyflow's
  `base.css` gives a handle `pointer-events: all` once it is a `connectionindicator`, so the app's CSS keeps the
  card-sized one off until a drag starts.
- `@xyflow/react/dist/base.css` is wrapped in `@layer xyflow`, so the app's unlayered CSS wins; only `base.css` is used.

**Check-widget changes**
- `--only modes` runs just the mode checks (140 checks, 8 screenshots). The full run includes them.
- The contrast check is alpha-aware (`contrast()` composites a colour with alpha over its background); each link's
  stroke must be 3:1 against the canvas and more than 0 px wide.
- Controls inside the zoomable canvas are measured by layout size (`offsetHeight`), not their scaled box: a 44 px
  target at zoom 0.5 draws 22 px. `.wg-ref` (an in-text reference) and sentences are exempt from 44 px as in-text
  targets (WCAG 2.5.8); the receipt strip's sentence buttons are now the full 44 px (the 32 px override is gone).
- Document checks: each support chip and each missing detail is drawn exactly once, and no receipt holds another
  paragraph's receipts.

**Seen in the screenshots, not fixed**
- Map text is small at Fit (zoom about 0.5 at 1280, 0.25 at 390); the strip and the zoom buttons carry the reading.
- The disabled primary button is grey ("Up to date"), as noted for S17.

## S17B notes

What S17B settled that the plan left open, and what the check run found.

**History**
- The panel is a right-hand overlay (680 px at most) beside the board and a bottom sheet (60% of the height, as tall as the Sources sheet) below
  860 px. It overlays the draft column, so the draft header's buttons are covered while it is open; the top bar,
  the primary button and the draft header keep their boxes (the stillness check compares them). It and the Sources
  drawer are exclusive: opening one closes the other. Escape closes it, the History button reads pressed while open.
- `WordsOverTime` draws one dot per version, the target range as a dashed band and a ring on the picked version;
  its caption is the sentence of `wordsText` ("83 words at version 1, 81 now; target 80 to 140."), not a number
  to read off the marks. Its marks are 3:1 against the panel in both themes (the check measures them).
- Compare is offered for a version other than the current one. Restore asks in place ("Restore version 1? The
  current version stays in the history.", Restore / Cancel); naming is an inline field (40 characters, Enter saves,
  Escape cancels, an empty name removes the tag). After a restore the board reloads and the toast reads "Restored
  version 1 as version 4.".
- When the graph's version moves on while the panel is open, `reloadHistory` asks again, and asks for the open
  comparison again too.

**Sources**
- "Copy with sources" is in the draft header and in Document mode; it copies the server's `draft_with_sources`
  string unchanged and says "Draft copied with sources.". The check reads the clipboard back and compares it with
  the server's string.
- The Sources drawer shows how a source is used: "3 quotes, used in paragraphs 2 and 3", or "Not used yet", from
  `BoardView.source_use`.

**Check-widget changes**
- `--only history` runs the history checks; the full run includes them after the modes.
- The role selectors for the top-bar buttons are exact. "Copy with sources" matched `name="Sources"` as a substring
  and broke S17's loop (see the plan errors).

**Check-widget: the 5.13 matrix**
- The Board is run at every cell of fixture, theme and size 5.13 names: the email and the cover letter, light and
  dark, at 640 inline, 1280, 1000 and 390 (the 640 and 360 inline runs of the email were there from S12; the
  letter's inline run is `check_letter_inline`, a short check of the card, its theme, its buttons and the sideways
  scroll). Until the last S17B commit the check produced 10 of those 16 board cells (plan error 33).

**Seen in the screenshots, not fixed**
- At 1280 the three version actions take two rows: "Name this version" drops under "Compare with current" and
  "Restore this version".
- Version 1 of a seeded session reads "ChatGPT" (a graph is created on the model channel, `graph/service.py:242`); a
  restore made from the board reads the same (plan error 25).
- At 1000 the draft header puts the copy pair on its own row at the right edge, and the top bar's tools take a
  second row under the title (both fixtures); at 1280 the tools sit beside the title.
- In the cover letter's Map some edge labels are clipped at the Fit zoom (the nodes are small there, see S17A).
- The history panel hides the right half of the Board while it is open, by design; the card text under it is cut at
  the panel's edge, not wrapped.
- The earlier S17 and S17A notes still stand for the toast over a drawer, the quote bar at 390 px, the Sign-off field,
  the cut-off passage list and `sentenceRow`.

## S18 notes

What S18 settled that the plan left open, what was run, and what was not.

### Start, check and stop the tunnel and the server (8.6)

All of it is `scripts/tunnel.sh`, run from the repository root. The board must be built first:
`npm run build:widget` writes the git-ignored `services/assistant-api/writing_graph_mcp/static/board.html`, and `up`
refuses to start without it.

| Command | Does |
|---|---|
| `bash scripts/tunnel.sh up` | Starts the user unit `writing-assistant-tunnel` (`cloudflared tunnel --no-autoupdate --url http://127.0.0.1:8811`), waits up to 30 s for the `https://….trycloudflare.com` line in that unit's journal, starts `writing-assistant-mcp` (`python3 -m writing_graph_mcp.cli --port 8811`, run in `services/assistant-api`) with `WRITING_GRAPH_PUBLIC_HOST` set to that host and `WRITING_ASSISTANT_DATA_DIR` set to the demo directory, waits up to 30 s for `https://<host>/health`, then prints `https://<host>/mcp`. Run again while both units are up it says so and prints the URL. |
| `bash scripts/tunnel.sh host` | Prints the current URL. Exits 1 and says so when the server was started with a different host, which means the tunnel restarted by itself. The fix is `down`, `up`, and the new URL in ChatGPT. |
| `bash scripts/tunnel.sh down` | Stops both units and clears a failed state. |
| `bash scripts/tunnel.sh --dry-run up` | Prints the two `systemd-run --user` lines and starts nothing. |

Check by hand: `systemctl --user is-active writing-assistant-tunnel writing-assistant-mcp`; `curl -fsS https://<host>/health`
answers `{"ok":true,"version":"0.1.0"}`; `journalctl --user -u writing-assistant-mcp` for the server's log.

- Both units are `systemd-run --user` transient units with `Restart=on-failure`, `RestartSec=3`, `MemoryMax=1G`,
  `MemorySwapMax=1G` and `-E PATH=$PATH` (the user manager's own PATH is old). The server is not started in dev mode.
- The host name is new on every start. After each `up`, put the new URL into ChatGPT (whether ChatGPT lets an existing
  entry's URL be changed, or needs a new entry, is for S19 to record in 4.13).
- A quick tunnel is reachable by anyone who has the URL, and the server has no sign-in (4.11). Only synthetic material
  goes through it. Run `down` after every session. It is stopped now.
- Overrides: `WRITING_ASSISTANT_PORT` (default 8811), `CLOUDFLARED` (default `~/.local/bin/cloudflared`),
  `WRITING_ASSISTANT_DEMO_DIR` (default `~/.local/share/writing-assistant-demo`; the server keeps its sessions there).
- If quick tunnels are blocked on the venue's network, the fallback in 8.6 is `ngrok` with a free account, which is the
  owner's step because it needs a sign-up.
- `cloudflared` 2026.12.0 (built 2026-12-03 14:52 UTC) is at `~/.local/bin/cloudflared`, installed at user level from the
  release's `cloudflared-linux-amd64`; its SHA-256 (`55a73f40…ba3ef`) matched the checksum the release lists. Recorded in
  1.5 (`01-reuse-map.md`).

### Gates and counts

| Gate | Commit | Command | Counts |
|---|---|---|---|
| 1 | a549654 | `bash scripts/verify.sh` | exit 0; vitest 3, pytest 254, 0 skipped; both Next builds; packaged runtime smoke |
| 2 | 9deb14a | `npm run verify:plugin`, then the first minute of 6.7 on the dev page | exit 0; 154 vitest tests, 253 server and graph tests, 302 checks, 26 screenshots |
| 3 | 4606991 | `npm run verify:plugin` | exit 0; 1810 checks, 121 screenshots; the 24 pictures of 5.13 and 8.7 looked at; `board.html` 1,083,724 bytes |
| S18 | bcb6f21 | `npm run verify:plugin`, then `bash scripts/verify.sh` | see the S18 row; `board.html` 1,086,221 bytes of 1,246,000 |

`board.html` has grown with the steps: 718,754 bytes at S14, 1,083,724 at S17B, 1,086,221 now. The budget is
`BUDGET_BYTES = 1_246_000` in `apps/chatgpt-widget/build.mjs`.

### The plugin package (`plugin/writing-assistant/`)

`plugin.json`, `mcp.json`, `skills/writing-assistant/SKILL.md`, `skills/writing-assistant/agents/openai.yaml`, four
assets and a README. `test_plugin_package.py` (15 tests) validates both JSON files against the published schemas
(with one decision, plan error 34), the 4.8 limits, that the skill names every model-visible tool and no app-only one,
and that the skill, `openai.yaml` and the server's own instructions use only words the server defines.

Left for the owner, because they are decisions and not build steps: `developerName`, `category` (the allowed list is
not stated anywhere I could read), `websiteURL`, `supportURL`, `privacyPolicyURL`, `termsOfServiceURL`, `license`,
`review.demo_recording_url`, and the real URL in `mcp.json` and `openai.yaml`. The package carries no `apps` or `hooks`
key. The logo and icon files in `assets/` were made once; no script that regenerates them is committed.

### The bridge (4.6, 5)

`Bridge` gained `tellModel`, `say` and `onTeardown`. `tellModel` and `say` resolve `"sent"` or `"unsupported"` and never
throw (plan error 38). On MCP Apps, `tellModel` is `updateModelContext` and `say` is `sendMessage`, each only when the
host declares that capability; the dev bridge answers `"unsupported"`. `window.openai.setWidgetState` is layered under
the key `writingAssistantView`. `chooseBridge` picks `dev` when the URL has `?session=`. The "Ask ChatGPT to find
support" action (plan error 39) sends the request when the host can, and otherwise copies it and says so in a toast.
After an edit on the board the model is told "The writer edited the graph on the board. It is now version N. Read it
again before changing it." The board has no control to leave full screen; the host provides one.

### Rung 3: the Inspector, through the public tunnel

`@modelcontextprotocol/inspector` 0.15.0, CLI mode, `--transport http`, against `https://<tunnel host>/mcp`:
`tools/list` returned 13 tools (11 visible to the model, `board_load` and `board_edit` visible to the app only), and
`resources/read ui://writing-graph/v1/board.html` returned `text/html;profile=mcp-app`, 1,086,221 bytes (the size of
`board.html` on disk), with `_meta.ui.domain` equal to the tunnel's origin, empty `csp` lists, `clipboardWrite`
permission and `prefersBorder`. That version is deprecated (plan error 42).

### Rung 4: the MCP Apps reference host

`examples/basic-host` of `modelcontextprotocol/ext-apps` v2.0.4 (commit 7af9a75), run as a standalone copy as scratch
user units on ports 8080 and 8081, connected to the same local server the tunnel fronts through a scratch CORS proxy
(plan error 41). The scripts, units and pictures of this run are in the session's scratch folder, not in the
repository. Observed, with no console error and no page error:

- The board opens inline in the host (`data-display` inline) and in full screen. In full screen the Board, Map and
  Document tabs each select and draw their own view (light), and the Board was also run in dark. The pictures were
  looked at.
- A board edit made in the host ("Add support" on a bare point, saved with Enter) was followed by the model-context
  update described next.
- The host declares `updateModelContext` (text) and does not declare `message`. The edit sentence of the previous
  section ("The writer edited the graph on the board. …") arrived in the host's Model Context panel. "Ask ChatGPT to find support" therefore took its fallback: the
  request was copied and the toast said so.
- The host hides its Model Context and Messages panels in full screen (`display:none`); the 100-character preview of
  the text is still in the DOM, which is where the run read it.
- A tab pill caught mid-transition in two screenshots is a timing artefact of the screenshot, not a defect; the
  settled picture is right.

What this does not show: how ChatGPT negotiates display mode, which style variables it sends, whether it honours
app-only visibility, or which confirmation prompts it shows. That is S19.

### What went wrong while building S18

- `scripts/tunnel.sh` was written before its tests, against the TDD rule. The tests were then mutation-checked:
  changing `Restart=on-failure` to `Restart=no`, and `MemorySwapMax=1G` to `0`, each made a test fail, and the script
  was restored.
- The `ask-support` check in `check-widget.py` first matched the gap, spine and requirement questions as well as the
  bare points. It now counts only `[data-wg-add-support]` blocks that say "Nothing backs this yet.".
- A first draft of the tunnel's wait loop was replaced by `have_url` and `wait_for`, which the tests can stub.
- Playwright's own actions on the reference host's form and its covered theme toggle crash headless Chromium ("Target
  crashed"). The run drives that form with `page.evaluate` and drives the board with ordinary Playwright locators.
- Type errors in `host.test.ts` and `mcpApps.ts`, and a duplicated button in `GapSocket.tsx`, were fixed before the
  commit.

## What S19 needs from the owner

S19 is the first step that needs the owner: a ChatGPT account with developer mode, and a person in front of it. Before
it, the board is built and `bash scripts/tunnel.sh up` has printed a URL whose `/health` answers. Keep the server's log
(4.12) and a screen recording running. The script is 6.5, layer 4; each "write down" is a row for 4.13.

1. Build the board, then `scripts/tunnel.sh up` (8.6).
2. In ChatGPT: Plugins, plus, "Add custom MCP server", the `/mcp` URL, no authentication, "Create as a plugin". Select
   it with `@`.
3. Paste the cutover notes (6.1) and say "Help me write an email to Dana, our VP of Operations, asking her to approve
   moving the Atlas cutover to 28 January." Write down: which tools were called; whether a confirmation prompt appeared
   and for which tool; whether the card rendered; what the model said about point 3 and the missing details.
4. "Open editor". Write down: whether full screen is offered; the theme and the style variables received; whether
   `board_load` reached the server (so app-only tools work).
5. Do E2 on the board. Write down whether the model's next turn knows the graph changed.
6. Say "The deadline is Friday 18 December." Expected: a `chat` source, then `fill_gap` with a quote. Write down
   whether the open board refreshed by itself or needed "Refresh".
7. Say "Write it properly, a bit warmer." Expected: `get_writing_graph` with the brief, then `submit_draft`. Write down
   whether any paragraph was rejected and why.
8. Say "Where does the 11 of 38 figure come from?" Expected: `trace_sentence`, and an answer that names the notes.
9. Repeat 3 to 5 with the job posting and resume. Watch for the model inventing an answer to R3.
10. Try the three negative prompts of 6.6. None should call a tool.
11. On the email, switch between Board, Map and Document, inline and full screen. For each mode write down what fits,
    what the host clips, and how editing feels; these notes decide D-2. Then say "Show me the map." Expected:
    `open_writing_graph` with `mode="map"`.
12. Say "What changed since the first version?" Expected: `get_writing_graph_history` with `compare_from=1`, and an
    answer that names the paragraphs that changed.
13. Say "Go back to the first version." Expected: `restore_writing_graph`. Write down whether a confirmation prompt
    appeared. Reopen the board: the draft is E1's. Then say "Undo that." Expected: a second restore, to the version
    before.
14. Click "Copy with sources" and paste it into a new message. Then ask "Give me the email with its sources." Expected:
    `get_writing_graph` with `include=["draft_with_sources"]`, and the text in the format of 8.5.

Also from S19 (07, S19): run both document types; write down for each mode how it looks inline and in full screen;
the owner chooses the leading mode (D-2); write back 4.13 as a table of what was observed with the date, 4.6's last
paragraph (what a full-screen board does during a model turn), the skill and tool descriptions where the model misused
a tool, and, for each review prompt of 6.6, the tools that actually ran. Any fix gets a test where one is possible, and
`npm run verify:plugin` is run again. Then stop the tunnel: `bash scripts/tunnel.sh down`.

## Plan errors and fixes

Each fix is in the same commit as the step that found it.

1. **Circular import of `Emphasis` (3.7, 1.2.1, 2.2).** The plan had `graph/models.py` import
   `models.Emphasis`, but in S9 `WritingSession` in `models.py` holds a `WritingGraph`, which makes
   the import circular. Fix: `Emphasis` moves to `primitives.py` and `models.py` re-exports it, as
   S1 did for `new_id`, `now_iso` and `TextSelector`. Found in S2.
2. **`validate_graph` contract (2.4 against 07 S2).** 2.4 said `validate_graph` raises on the first
   violation; 07 S2 says it returns a list and never raises. Fix: `validate_graph` returns
   `[(code, message, node_id)]`; the new `check_graph` raises `GraphError` for the first one and is
   what change sets and loads call (2.4, 2.10 and 3.7 updated). Found in S2.
3. **No code for a wrong id prefix (2.4 against 07 S2).** 07 S2 requires an id with the wrong
   prefix for its kind to be rejected, but 2.4 had no code for it. Fix: new code `bad_id` in the
   2.4 table; evidence may also carry a `gap_` id because a filled gap keeps its id. Found in S2.
4. **`text_sha256` definition (2.2 against 07 S3 and 6.1).** 2.2 said `canonical_sha256` of the
   text (sha256 of its JSON string); 07 S3 says sha256 of the UTF-8 bytes. The three hashes printed
   in 6.1 are of the UTF-8 bytes (checked: canonical JSON gives `97087f5b…` for the notes, 6.1 says
   `20040c20…`). Fix: 2.2 comment now says UTF-8 bytes; `span_sha256` stays canonical JSON of
   `{source_id, start, end, exact}`. Found in S3.
5. **`apply_changes` had no way to return the new graph (2.10).** It returned only `ChangeResult`
   while working on a copy and leaving the input untouched. Fix: it returns
   `(new_graph, ChangeResult)`. 2.10 also now says that checks run after each change, so the
   failing index is exact. It defines `Issue` (`code`, `message`, `node_id`, `change`), which the
   plan named but never defined. And it names three codes the operations need but 2.4 lacked:
   `invalid_change`, `unknown_edge` and `not_a_sibling`. Found in S4.
6. **Support hints had no counting rule (2.9 against 5.x).** 2.9 gave the messages for
   `support_below_target` and `support_above_target` but did not say what `{n}` counts, whether
   child points or open items count, or how a point with only a gap compares with the minimum.
   Under a literal reading, a point holding only a gap would get "0 of 1 to 3 pieces of support"
   as well as its `open_gap`. Fix: 2.9 now uses the support ring's numbers from 5.x. `have` counts
   confirmed evidence and backed child points; `open` counts gaps, suggestions and open child
   points. The hint fires when `have + open < min`, which is when the ring draws an empty slot.
   Found in S5.
7. **The outline could not carry what later steps read from it (3.2 against 3.2 and 3.4).**
   `outline_to_content_plan(outline)` must set each paragraph's emphasis to the owner's resolved
   emphasis, but `OutlineParagraph` had no emphasis and the function gets only the outline.
   `DraftSentence.placeholders` lists gap node ids, but `OutlineUnit` carried only gap labels.
   Assembly writes the greeting and sign-off "as their literals", which the outline did not
   hold. Fix: `OutlineUnit.gap_ids` (same order as `gap_labels`), `OutlineParagraph.emphasis` and
   `OutlineParagraph.literal`, added to 3.2. Found in S6.
8. **Four gaps in the validator's contract (3.3).** (a) A writer may fold a fact into the lead
   sentence, but `link_not_connected` allows only the unit's or the lead's `evidence_ids`, and
   3.2 gave the lead only its backing evidence, so folding always failed. Fix: a unit's
   `evidence_ids` and `quotes` cover every confirmed piece of evidence it owns, written or
   backing. (b) `unit_not_written` named omitted and unconfirmed nodes, which are not in the
   brief, so the validator cannot tell them from unknown ids. Fix: they get `unknown_unit`; the
   code is for backing units. (c) 3.3 defined numbers with a second regular expression that
   differs from the one behind `number_not_in_source` (it matches `4` in `B4` and keeps `%`).
   Fix: both use `evidence.number_tokens`. (d) `ValidationReport` was named, not defined. Fix:
   `accepted`, `rejected`, `errors`, `warnings` of `ComposeIssue`. Found in S7.
9. **Draft step contracts (3.4 to 3.6, 2.9) and an S6 bug.** (a) No step computed `over_budget` or
   `too_many_paragraphs`: S5 deferred only the draft findings to S8, and 2.9 did not say what they
   count. Fix: `compute_findings(graph, draft=None)` computes both from the outline, and the draft
   findings when given a draft; 2.9 now says what each counts. The S5 test that asserts a full
   findings list gains the `over_budget` its six-unit paragraph really has. (b) 3.5 and 3.6
   passed the session to `regenerate`, `reconcile`, `trace_sentence` and `trace_node` while S8's
   tests come before the session fields of S9. Fix: they take `(graph, draft)` and return new
   values; S9's service loads and saves. (c) `DraftSentence.node_id` was required, but the
   greeting and sign-off have no node. Fix: `str | None`. (d) Undefined: the bullet layout, how
   paragraphs are matched after an outside edit (a paragraph added by hand had no owner), what
   `"all"` does with a hand-edited paragraph, a composer that drops a paragraph, a rejected new
   paragraph, `DraftStatus`, and the trace error codes. Fix: 3.4 to 3.6 now define each, with two
   new `ComposeCode`s, `edited_by_hand` and `paragraph_missing`. (e) My S6 fingerprint left out
   the document fields that 3.5 lists (`doc_type`, `reader`, `person`, `brief`, `target_words`), so
   changing the reader or person would not have made any paragraph stale. Not a plan error; fixed
   in `outline.py` and covered by a parametrized S8 test. 07 S6's note now lists the fields. Found
   in S8.
10. **`create_graph` signature and the change limit (3.1, 2.3, 3.7).** 3.1 had
    `create_graph(payload, channel) -> WritingSession`, but writing the first draft awaits a
    composer, the service takes its store and composer (07 S9's note), and the tools return
    `GraphResult` (4.4). Creation also went through `apply_changes`, whose 20-change limit a
    realistic payload passes (one source, three points with five facts each is 21). Fix:
    `async create_graph(payload, channel, *, store, composer) -> GraphResult`, and
    `apply_changes(..., limit=None)` for creation only; 2.3's table says the limit is for edits.
    The stored draft types move from `draft.py` to `graph/models.py`, because `WritingSession`
    holds them and `draft.py` imports `outline.py`, which imports `assistant_api.models` (3.7).
    The payload models forbid unknown fields, as 4.4 says of the tool arguments. Found in S9.
11. **The E1 to E2 word diff has more than two changed runs (8.7, 8.4 against 6.3).** 8.7 said the
    compare after E2 shows paragraph 2 with "one removed and one added" run. The 8.4 algorithm
    (tokens `\S+|\s+`, `SequenceMatcher`, `autojunk=False`) on the 6.3 texts gives four removed
    and three added runs between five `same` runs: "In the" to "On", "December test run," to
    "December,", "still " removed, "reconciliation." to "the reconciliation test.". Fix: the 8.7
    Python row and the Gate 3 screenshot row now say so, and `test_graph_history.py` asserts the
    exact twelve runs, which is stronger than a count. Found in S10A.
12. **`graph_hash` could not match after a restore (8.4).** 8.4 said a restored graph's
    `graph_hash` equals the checkpoint's, but defined the hash over the whole graph JSON, and the
    restored graph takes the next `version`. Fix: `graph_hash` is `canonical_sha256` of the graph
    JSON without `version` (the 01 reuse-map function). Also in 8.4: the stored draft has
    `previous` emptied (`{}`; the field is a dict, not optional), the `summary` example now shows
    the built wording ("1 detail edited.", "Paragraph 2 of 5 rewritten."), and 3.7's table lists
    `history.py`'s real imports (`evidence`, `outline`, `rules` as well). Found in S10A.
13. **Tool results are `Annotated[CallToolResult, Model]`, not a bare pydantic model (4.4).** 4.4 said
    every result is returned as a pydantic model and also that its text content is one or two plain
    sentences. A pydantic return makes the text content a JSON dump, and probe B's "no output schema"
    holds only for a bare `CallToolResult`. Fix: every tool returns
    `Annotated[CallToolResult, Model]`, which gives the output schema of `Model`, the sentence as text
    and `structuredContent` validated against `Model` (verified by probe on mcp 1.27.2). 4.4 now says so
    and `text.py` builds the sentences. Found in S11.
14. **S11's done-when ran the CLI before the board exists (4.2, 7 S11).** 4.2 says the server refuses to
    start without `board.html` unless `WRITING_GRAPH_DEV=1`, and S12 is what builds it, so the S11 check
    `python3 -m writing_graph_mcp.cli --port 8811` could never pass as written. Fix: the check runs with
    `WRITING_GRAPH_DEV=1`; 07 S11 says so. Found in S11.
15. **Unknown top-level tool arguments were dropped silently (4.4).** 4.4 said the schema is strict about
    unknown fields. FastMCP's argument model has no `extra="forbid"`, so a misspelt optional field such as
    `gretting` was ignored and the greeting was lost without an error (a typo nested inside the payload
    was already refused). Fix: `forbid_unknown_arguments` sets `extra="forbid"` on each tool's argument
    model after registration and `additionalProperties: false` in its schema; `test_unknown_arguments_are_refused_at_every_level`.
    It relies on `mcp._tool_manager`, so the `mcp>=1.27,<2` pin matters. Found in S11.
16. **Contrast of ink on a tint was stated as a range that is not true (05 5.5).** The table said "ink on
    tint 15.7 to 16.0" for light and gave nothing for dark. Computed from the hex values the real range
    is 15.65 (tint 4) to 16.03 (tint 2), so two tints fell outside the stated one. Fix: 05 5.5 now gives
    one ratio per tint, light 15.88 16.03 15.95 15.65 15.96 and dark 10.46 10.50 10.34 10.55 10.09, and
    `scripts/check-contrast.py` compares each. No colour changed; every pair is far above 4.5. Found in S12.
17. **S11 named the board build `npm run build:plugin-board`; the plan calls it `build:widget` (07 S12).**
    This was S11's code, not the plan: `cli.py`, `server.py` and the `.gitignore` comment carried the
    wrong script name, and the CLI refusal message would have sent the owner to a command that does not
    exist. Fix: all three say `npm run build:widget`. Found in S12.
18. **S10B's `index.ts` lacked `source_use` and `SourceUse` on `BoardView` (S10B, 4.7).** The server
    returns `source_use` in the board view and the generated JSON schema had it, but the hand-kept
    `packages/contracts/src/index.ts` did not, and `export_contracts.py --check` covers only
    `packages/contracts/schema/`. The widget could not read what the server sends. Fix: `SourceUse`,
    `QuoteIn` and the `Change` union are in `index.ts`, and `BoardView.source_use` is typed. Found in S13.
19. **Each sentence is a button (5.11, 07 S14).** 5.11 said each sentence of the draft is a `button`.
    A real `<button>` is an inline-block and cannot wrap across lines, so a sentence of two or three
    lines would become a box. 5.11 also asked for targets of 44 px in both directions, which a sentence
    inside a line of text cannot be without breaking the paragraph. Fix: a sentence and a placeholder
    pill are each a `span role="button"` with `tabindex="0"`, Enter and Space handlers and a visible
    focus ring; only the first run of a wrapped sentence is a tab stop. 5.11 now says so and gives the
    inline-text exemption (WCAG 2.5.8); 07 S14's note says "selectable", not "a button". The 44 px
    assertion in `check-widget.py` on `button`, `[role=menuitem]` and `textarea` is unchanged; `loop()`
    counts the sentence spans instead. Found in S14.
20. **S15's file list and the rules it left open (07 S15, 3.3).** 07 S15 names three files, but the step also
    needed `models.py` (the `AddChange` and `EditChange` unions), `compose.py` (the composer that hands the host's
    paragraphs to `regenerate`), `draft.py` (`accept_submitted`), `text.py` and `instructions.py`. 3.3 also did
    not say what `submit_draft` does when nothing is accepted, when an id is sent twice, or which channel the
    history entry carries. Fix: nothing accepted saves nothing and records nothing; a repeated id is
    `invalid_change`; a paragraph that is not asked for, or was edited by hand, is refused with a single
    `unknown_paragraph` or `edited_by_hand` issue in `rejected`; the entry is channel `model`. Found in S15.
21. **`SentenceTrace.requirements` was a list of strings (03 3.6, 6.4).** 03 typed it `list[str]`, but 6.4 asks the
    trace of the R3 sentence (and of R2 in C3) to show the requirement with its own words from the job posting, and a
    string cannot carry a quote. Fix: `requirements: list[TraceRequirement]` with `id`, `text` and `quote` (the same
    shape as an evidence quote, or `None`); `_trace_quote` in `draft.py` builds it, the widget's `trace()` mirrors it and
    `TracePanel` draws "What the job asks for" with the words marked. 03 now says so. Found in S16.
22. **The lane's four columns do not fit the board pane at 1280 (05 5.6).** 05 folds "Because" under "You say" only
    below 1180 px, and the plan's minimums for a graph with a requirement lane (rail 3 + 132 + 208 + 260 + 260 + gaps) need
    about 890 px, while the board pane is 60% of the width: 768 px at 1280. The first check-widget run caught the Because
    column clipped by the draft pane and the pane scrolling sideways. Fix: for a graph with requirements the fold applies
    below 1500 px (`@container (max-width: 1499px)` on `.wg-spine[data-lane]`); a graph without requirements keeps 1180.
    05 now says so. Found in S16.
23. **The thread colour of a link into the main point is undefined (08 8.3).** 8.3 draws a `supports` edge "in the thread
    colour", but a thread belongs to a point and the main point has none, so the point-to-main-point links were drawn
    with `threadColour(null)`, which is `"transparent"`: the first browser run saw the map without them. Fix: such a
    link takes its source point's own thread (`mapLayout.ts`, red first in `mapLayout.test.ts`), with a neutral CSS
    fallback and a guard in `MapEdge.tsx`; the check now asserts every link is at least 3:1 against the canvas. 08 now says so.
    Found in S17A.
24. **Quote labels need a wider gap than the columns (08 8.3).** 8.3 sets one column gap, and a quote link's label (the
    first four words) is wider than 56 px, so it ran behind the cards. Fix: `QUOTE_GAP` of 136 px between a source and its
    quotes only (`mapLayout.test.ts`). Found in S17A.
25. **A restore from the board is attributed to "ChatGPT" (08 8.4, 8.2).** `restore_writing_graph` has no channel
    argument and `service.restore` defaults `channel` to `"model"` (`graph/service.py:513`), so the version a board
    restore makes reads "ChatGPT" in the list, not "You". Not fixed: the tool's input shape is settled in 08 and
    changing it touches the contracts; the History list is right for every other cause. Found in S17B. An owner
    decision for after S19: add `channel` to the restore tool, or let the server read it from the caller.
26. **A change to a piece of support has no thread (08 8.4).** 8.4 groups the node changes "by thread", but
    `NodeChange.thread` is `node.thread` (`graph/history.py:465`), which only a point has; the probe gave
    `thread: null` for an edited quote, so every change to support landed under "Not under a point". Fix:
    `groupChanges` in `lib/history.ts` places a change by its own thread, else by the point its `supports` edge
    goes to in the current graph, else leaves it unplaced (a removed piece); `history.test.ts` has the three cases
    and `check_history` asserts the group's title is the point's text. Found in S17B from the screenshot.
27. **`document.body.textContent` is not the page's words (5.13 step 4).** The board is one inlined script, so the
    body's text holds every string of the bundle. An assertion like `body.textContent.includes("Named.")` is true
    before the notice is ever shown. Four checks were vacuous this way (three in S17B, one in S17A: "These two
    cannot be connected."). Fix: the check reads `.wg-toast-region` for a notice (the `TOAST` expression in
    `check-widget.py`), and the clipboard check polls until the system clipboard equals the server's text, which
    headless Chromium lags behind the toast by a moment. Found in S17B; the S17A check is repaired in the same commit.
28. **The top bar's tools run past 390 px with one more button (05 5.6, 08 8.1).** The History button made the tools
    row 451 px wide in a 390 px frame (`flex: none`). Fix: below 860 px `.wg-topbar-tools` may shrink and wrap
    (`history.css`); the stillness check at 1280 is unchanged. Found in S17B.
29. **A role name matches by substring (5.13).** `get_by_role("button", name="Sources")` is a case-insensitive
    substring match, so the new "Copy with sources" button made S17's drawer loop fail with a strict-mode error
    (the first `verify:plugin` of Gate 3 exited 2). Fix: the top-bar selectors are `exact=True`; `--only history`
    alone did not run that loop, which is why the full run found it. Found in S17B.
30. **The cover letter's top bar wrapped at 1280 (05 5.6, 08 8.1).** With the History button the tools did not fit
    beside the title and the reader line, so they dropped to a second row on the letter only (the email's title is
    shorter). Fix: `.wg-topbar-name` is `flex: 1 1 280px`, so the reader line drops under the title before the tools
    drop a row (`board.css`). Found in S17B from the 1280 letter screenshot.
31. **The draft header's two copy buttons wrapped one at a time (05 5.8, 08 8.5).** With "Copy with sources" the
    header held four controls and the last one sat alone on a second row. Fix: the two copy buttons are one
    `.wg-draft-copy` group at the right edge (`DraftPane.tsx`, `draft.css`), so they wrap together. Found in S17B from
    the screenshots.
32. **The History sheet covered the top bar at 390 px (08 8.4).** At 80% of the height its edge ran through the row of
    tools; at 68% through the Structure and Draft switch. Fix: 60% of the height, as tall as the Sources sheet, so the
    whole top bar shows (`history.css`). Found in S17B by opening it at 390 and looking.
33. **The check covered 10 of the 16 Board cells of 5.13 step 3.** The plan crosses two fixtures with light and dark at
    inline, 1280, 1000 and 390; `BOARD_RUNS` had no dark 1000 or dark 390 and the cover letter had no inline run.
    A passing check was not the whole matrix, and Gate 3 asks for all twenty-four pictures. Fix: `BOARD_RUNS` gains
    dark 1000 and dark 390, and `LETTER_INLINE_RUNS` adds the letter at 640, light and dark. Found in S17B by
    counting the screenshots against 5.13 before the gate.
34. **`mcp.json` in the plan is not valid against the published schema (4.8).** The plan's `mcp.json` puts
    `extensions["com.openai"].auth.type = "none"` on the server entry, as OpenAI's documentation does. The published
    `mcp.schema.json` allows only `type`, `url` and `headers` there. Both cannot be followed. Fix: the file follows the
    documentation, and `test_plugin_package.py` asserts that the server entry has exactly `type`, `url` and
    `extensions` (with the documented value), no `headers`, and one server. Which of the two the submission page
    accepts is not known; S19 or S21 will find out.
35. **`review.test_cases` is not a placeholder string (4.8, 6.6).** The plan's draft has
    `"test_cases": "<five positive and three negative; drafted in 6.6>"`. The documented shape is
    `{"positive": [...], "negative": [...]}`, where a positive case has `description`, `prompt`, `tools_triggered` and
    `expected_behavior` and a negative one `description` and `prompt`. Fix: the five and three cases of 6.6 are split
    into those two lists, and the test checks the five and three, the exact field names of each, and that every tool a case names exists and
    is visible to the model.
36. **`apps` and `author` (4.8).** The plan left both to be read from the manifest reference at build time. Read: the
    manifest's `extensions["com.openai"]` has `interface`, `review` and `publication` and no `apps` or `hooks`, and a
    package that carries `apps` or `hooks` cannot be submitted; `author` is an object `{name, email, url}` and may be
    left out. Fix: neither is in the package, and a test fails if `apps`, `hooks`, `skills` or `mcpServers` appears under
    `extensions["com.openai"]`, or `apps` or `hooks` at the top level. The top-level keys are
    limited to `$schema`, `name`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `keywords`
    and `extensions`.
37. **The `category` value (4.8).** The plan says "from the allowed list". No page I could read states the list. Fix:
    `category` is left out of `plugin.json` and listed as the owner's field in the package README and above.
38. **`tellModel` and `say` return `Promise<void>` (4.6, 5).** The board has to tell the writer when the host could not
    send something, and `void` cannot say that. Fix: both resolve a `HostReply`, `"sent"` or `"unsupported"`, and never
    throw; `host.test.ts` covers the unsupported case on both bridges.
39. **"Ask ChatGPT to find support" was in 4.6 and in no step of S13 to S17B (4.6, 7).** Nothing built it, and it is
    the one board action that needs `say`. Fix: it landed in S18 with the bridge (`askToFindSupport`, a button under a
    bare point, a fallback that copies the request when the host cannot send it), with unit tests and a check in
    `check-widget.py`.
40. **`agents/openai.yaml` names no tool (6.5 layer 1, 4.7).** The plan has the test check the tools named in the skill,
    in `agents/openai.yaml` and in `instructions.py`, and the first draft of the check also refused a file that named
    none, so it would not be vacuous. The one sentence of `openai.yaml` is prose for a person and names no tool, so
    that rule failed a correct file. Fix: the skill and the instructions must name tools (the check says so), and
    `openai.yaml` may name none; whatever it does name must be the server's own.
41. **Rung 4 is not a one-line setup (4.9, 8.6).** The plan says to run `examples/basic-host` pointed at the local
    server. Three things were missing: the ext-apps monorepo cannot be installed without `bun` (fix: a standalone copy of
    `examples/basic-host` with `--ignore-scripts`); the server has no CORS and the host runs in the browser (fix: a
    scratch CORS proxy in front of the local server; the server itself stays without CORS, and whether ChatGPT needs it
    is for S19 to see); and Playwright's own actions on the host's form crash headless Chromium (fix: drive the form
    with `page.evaluate`). The driver is not in the repository.
42. **The Inspector is a deprecated version (4.9).** `npx @modelcontextprotocol/inspector` installs 0.15.0, and npm says
    versions before 1.0.0 are unsupported and a v2 exists. Fix: rung 3 ran with 0.15.0 in CLI mode (`--cli … --method
    tools/list` and `resources/read`), which is what the plan needs from it; moving to v2 is for whoever repeats it.
43. **`verify:plugin` did not run the S18 tests (6.5, 7).** The script's pytest step listed `test_graph_*.py` and
    `test_mcp_server.py`, so a later fix to the skill or the package could pass `verify:plugin` while breaking
    `test_plugin_package.py`, and S19 is told to re-run `verify:plugin` after every fix. Fix: `scripts/verify-plugin.sh`
    also runs `test_plugin_package.py` and `test_tunnel_script.py` (299 tests in that step, 275 before).
