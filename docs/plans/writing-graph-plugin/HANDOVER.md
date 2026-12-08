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
| S7 | (this commit) | `pt services/assistant-api/tests/test_graph_compose.py -q`, then the full suite | 33 passed (each of the 11 validator error codes rejects its paragraph alone; both warnings); full suite 187 passed |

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
