# Writing Assistant: plan for a ChatGPT plugin

**Status: a plan for review, written 2026-12-08. Nothing in it has been built.**
Base: this repository at `d468cc0`. Implementation starts only after review, at step S0 of part 7.
Part 8 was added the same day from the owner's answers: three view modes, version history,
stronger sources, the tunnel, and the name "Writing Assistant".

## The idea

Most writing help produces text and hides the reasoning. This does the opposite. The writer and
ChatGPT first build a small graph: one main point, up to five supporting points, the evidence
under each, the role's requirements for a cover letter, and the ask. The graph is shown as a
board on which every node says what it will become in the document ("Opening paragraph",
"Paragraph 2 of 5", "A sentence in paragraph 3", "Missing: deadline"). The draft is produced
from the graph, paragraph by paragraph, and every sentence keeps a link to the point and the
exact source words it rests on.

Three behaviours carry the product:

- **Edit the structure, and only the affected paragraph changes.** The other paragraphs stay the
  same strings.
- **Click a sentence, see why it is there.** Point, evidence, the quoted words in the source.
- **What is not supported is visible.** A point with nothing behind it is flagged. A detail
  nobody supplied is an empty socket and a `[missing: …]` marker in the draft, never an invented
  fact.

Style is part of the graph: length, tone, sentences per paragraph, words per sentence and pieces
of support per point are set for the document and can be overridden on any node, in free text or
in numbers.

Every accepted change is kept as a version that can be compared with any other and restored, and
the draft can be copied with numbered sources. The same graph can be drawn three ways: Board
(the outline), Map (nodes and links) and Document (the text with its receipts). Part 8.

## What the plan recommends

1. **Three modes over one graph, Board first.** The argument is a shallow tree whose order is the
   document's order, so the structured Board is built first and carries the loop. Map (a
   node-link canvas with a fixed layout) and Document (the text with its sources) are drawings
   of the same data, added in S17A, so the owner can try all three in ChatGPT and pick the one
   that leads (D-2, after S19).
2. **The server owns the graph and the checks; the model proposes.** Quotes are verified against
   the source character for character. A number in a sentence must appear in that sentence's
   support. A suggestion from the model with no source stays unconfirmed until the writer
   confirms it on the board, and the model cannot confirm its own suggestion.
3. **Three writers behind one validator.** The writer's own sentences in order (always
   available, no model), ChatGPT through a tool that checks what it returns, and optionally the
   server's own model call.
4. **Build one loop first.** Five tools, the plain writer, the email example and a minimal board
   make a complete demonstration (part 4, section 4.10; part 7, gate 2). Everything else is
   added to something that already works.
5. **Meet ChatGPT early.** Nothing in this plan has been observed running in ChatGPT. Part 7
   advises a first connection as soon as there is a card to draw (S12), not at the end.

## The files

| File | Lines | What it answers |
|---|---|---|
| `README.md` | this file | Summary, hackathon status, what is and is not verified, open decisions |
| `01-reuse-map.md` | 181 | What is reused from this repository, file by file; which ideas are taken from the two other projects and re-implemented; new dependencies; what each choice costs |
| `02-graph-model.md` | 522 | The smallest graph that serves both documents: types, relations, rules, what each node becomes, quotes and "backed", gaps, style, findings, change sets and versions |
| `03-pipeline.md` | 493 | Notes to graph to outline to draft; the three writers and the validator; the draft's sentence map; what an edit does to the draft; tracing |
| `04-plugin-and-mcp.md` | 715 | The MCP server, the thirteen tools, the board resource, how the writer edits in ChatGPT, the skill, the plugin package, how to run it, the smallest build, security, what is unverified |
| `05-design-and-ui.md` | 686 | The design: two visual ideas, principles, colour and type tokens, layouts at four sizes, components, interactions, three data marks, wording, accessibility, the front-end build, visual checks |
| `06-demos-and-verification.md` | 764 | Synthetic material, the two fixtures, both demos step by step with exact expected text and offsets, the four layers of checks, review test cases, a two-minute demo script, limits |
| `07-implementation-steps.md` | 737 | Steps S0 to S21 (with S10A, S10B, S17A, S17B) with the test written first for each, four gates, a one-day cut |
| `08-modes-history-sources.md` | 505 | The owner's answers: the name, Board / Map / Document modes, version history with compare and restore, numbered sources, the `cloudflared` tunnel, the checks they add, a cut order |

Read in order, 01 to 08. Parts 2 and 3 define the names that parts 4 to 8 use. Part 8 was
written last and wins where it differs from an earlier part.

## Where the brief is answered

| The handover asked for | Where |
|---|---|
| Map each project to files, symbols and tests; reuse, adapt, dependencies | Part 1 |
| The smallest graph model for both examples | Part 2, with both examples as graphs in 2.11 |
| Notes to editable graph to outline to draft | 3.1 to 3.3 |
| How graph edits affect the draft | 3.5, shown in 6.3 (E2) and 6.4 (C2, C3) |
| How a writer traces a sentence to its support | 3.6 and 5.8, shown in 6.3 |
| Where a skill fits | 4.7 |
| How MCP exposes graph operations | 4.4 |
| How the user edits the graph in ChatGPT | 4.6 and part 5 |
| The smallest implementation that shows the constructor | 4.10; built by S0 to S14 |
| One end-to-end demo per document type, with a missing-support case | 6.3 and 6.4 |
| An ordered implementation plan with focused checks | Part 7 |
| Open decisions | Below |
| Unverified sources and dependencies | Below, and 4.13 |
| Hackathon format and rules for existing projects | Below. Not confirmed; the organisers have to be asked |
| The owner's follow-up: several modes, version history, sourcing, a tunnel, the name | Part 8 |

Style controls, asked for separately, are in 2.8 (the model), 3.3 (how they reach the writer) and
5.7 to 5.9 (the style sheet, the length bar, the rhythm strip).

## The hackathon

From the event page and OpenAI's forum announcement, both read on 2026-12-08:

- "Thu, Dec 10 at 9:00 AM – 7:00 PM (PST)". One day.
- "This event is fully in-person in San Francisco."
- "You can apply individually or as a team of up to three people." "every attendee must apply and
  be approved." "Submitting an application does not guarantee a seat; approved applicants must
  confirm their attendance." Review is rolling and space is limited.
- "Prizes include $1,000,000 in OpenAI API credits". "finalists will pitch to the OpenAI team and
  top VCs." Attendees receive API credits for their projects.

Sources: <https://events.cerebralvalley.ai/e/openai-built-for-chatgpt-sf-hackathon>,
<https://community.openai.com/t/built-for-chatgpt-hackathon-san-francisco-dec-10/1424934>.

**Not stated anywhere I could read:** the venue address, any remote option, an application
deadline, when building may start, whether a project begun earlier is allowed, the submission
format and deadline, the judging criteria, how the prize is split, any technical requirement
beyond building for ChatGPT. No rules page or FAQ was linked.

So the demo cannot be called competition-ready on the strength of this plan. That needs the
answers below.

### Questions for the organisers

1. May a team bring a repository started before the day? If only new code counts, does a written
   plan count as earlier work?
2. What is submitted, where, and by what time? A repository, a recording, a live demo, a plugin
   submitted for review?
3. Must the plugin be reachable at a public address, or is a tunnel from a laptop acceptable?
4. What are the judging criteria?
5. Is developer mode with custom MCP servers enabled on the accounts used on the day?
6. Are the terms of the pitch to investors available before the day?

Part 7, section 7.8, has a schedule for each answer to question 1.

## What was checked, and what was not

**Checked on this machine on 2026-12-08:**

- The base repository's code, read at `d468cc0`. Line numbers in part 1 are from that commit.
- The MCP Python SDK, version 1.27.2, with three small probes (4.3): tool metadata and
  annotations, structured results with output schemas, stateless JSON requests, plain routes
  beside the MCP endpoint, the host check, and a resource with the MCP Apps MIME type.
- The colour tokens: every contrast ratio in 5.5 was computed with the WCAG formula.
- The demo numbers in part 6: a throwaway script that follows the rules of parts 2 and 3 produced
  the strings, offsets, hashes and word counts. That script is not the product. The numbers are
  expected values for code that does not exist.
- Package versions, from the npm registry.
- OpenAI's plugin documentation, read on the same day: building, the manifest reference outline,
  the UI guidelines, connecting a custom server, submission.

**Not checked:**

- **Anything inside ChatGPT.** Whether the board renders, receives the tool result, may call
  tools, is refreshed during a model turn, goes full screen, and whether the skill attaches to a
  plugin made from a custom server. The thirteen rows of 4.13, each with a fallback.
- `cloudflared` and `@xyflow/react` have not been installed or run here (8.6, 8.3).
- The exact `plugin.json` example, and the shape of `author` and of the `apps` entry (4.8).
- The documentation pages on authentication, extensions and app review.
- Parts of the `@modelcontextprotocol/ext-apps` 2.0.4 interface: the signature of the
  model-context update and the React helpers. Read the installed package before using them.
- Whether `FastMCP(instructions=…)` reaches the client. One assertion in S11 settles it.
- `pip install -e` with two top-level packages in one project (1.2.1). Checked once in S11.
- The size of the built board, and whether the host limits it.
- The base repository's full gate, `bash scripts/verify.sh`, was not run while writing this. S0
  runs it and records the result before any change.
- Every size and every hour in part 7. They are estimates.
- The repository's memory index did not answer when this was written, so the plan rests on the
  source as read, not on recorded decisions. If an earlier decision in this repository conflicts
  with something here, the earlier decision should be looked at before the step it touches.

## Limits of the product, as planned

These are true of the design and should be said in a demo, not found by a judge.

- **"Backed" means present, not proven.** The server checks that the quoted words are in the
  source and that numbers match. It does not check that the evidence supports the point. That
  judgement stays with the writer.
- **Number words are not checked.** "eleven" in a sentence is not compared with "11" in a source.
  Digits are.
- **The plain writer is plain.** Without a model the draft is the writer's own sentences in
  order. That is a deliberate first state, and it is not a finished letter.
- **Two document types.** Emails that ask for a decision, and cover letters. The model could carry
  others; nothing else is designed or tested.
- **No accounts.** A graph is reached by an unguessable id. That is acceptable for synthetic
  material over a tunnel and not for real users (D-9).

## Open decisions

Each has a recommendation, which the plan follows. Changing one before the step it blocks is
cheap; changing it after is not.

**D-1. Who writes the draft first.**
Options: the plain writer only; ChatGPT through `submit_draft`; the server's own model call.
Recommendation: in that order. The plain writer is what the tests assert and needs nothing.
ChatGPT as writer needs no key and is validated the same way. The server's writer makes the
board's "Update draft" produce polished text without a chat turn; it is built last (S20), and it
is worth having for a stage demo if API credits are to hand.

**D-2. Which view leads.**
Settled 2026-12-08 in part: all three are built (8.3). Board, the structured outline, is built
first and carries the loop; Map (`@xyflow/react` with the plan's own fixed layout, no layout
engine) and Document follow in S17A. Still open: which one the demo and the inline card lead
with. The owner decides after trying all three in ChatGPT (S19).

**D-3. The front-end build.**
Options: one esbuild script; Vite with a single-file plugin.
Recommendation: esbuild. One dependency, one short script, one output file.
Revisit when: hot reloading is missed during S13 to S17.

**D-4. Motion.**
Options: CSS transitions and the View Transitions API; an animation library.
Recommendation: CSS. The design has three motions, each an answer to something the writer did.
Where the View Transitions API is missing, the change is instant.

**D-5. The tunnel.**
Settled 2026-12-08: a `cloudflared` quick tunnel, no account, started and stopped by
`scripts/tunnel.sh` as two systemd user units (8.6). Its hostname changes on every start, so the
plugin entry in ChatGPT is updated or made again after a restart (4.13). `ngrok` with a fixed
hostname is the fallback if that proves too slow on the day.

**D-6. One changing tool or three.**
Options: `add_to_writing_graph` (cannot destroy), `change_writing_graph` (can) and `board_edit`
(board only); or one tool for the model.
Recommendation: three, because the destructive hint is expected to decide when ChatGPT asks for
confirmation, and adding a point should not need one. This is a guess about the host. S19
observes it and merges the tools if the guess is wrong.

**D-7. What colour means.**
Options: the thread (a point and everything under it); the source a passage came from; status.
Recommendation: the thread. It is what the eye follows from the board to the draft. Status is
carried by shape and words, the source by the chip's text.

**D-8. A graph page in the existing web app.**
Options: none; a read-only view; the full board.
Recommendation: none in this plan. The session already stores the graph, and the existing page
keeps working because the graph is projected to its plan model (3.2). The board's dev bridge is
the pattern for mounting it there later.

**D-9. A public deployment.**
What it needs: sign-in (OAuth) so a graph belongs to an account, a way to delete, a retention
limit, encryption at rest, rate limiting, a host with a fixed HTTPS address and domain
verification.
Recommendation: do not deploy publicly for the hackathon. Use a tunnel and synthetic material.
Decide this before S21 if the plugin is to be listed.

**D-10. Names.**
Settled 2026-12-08: "Writing Assistant", plugin id `writing-assistant` (8.2). The tools keep
`…_writing_graph`, because the graph is what they act on, and so do the Python package, the
environment variables, the resource URI, the branch and this directory.

**D-11. An unsupported point: written and flagged, or held back.**
Recommendation: written and flagged. The writer sees the weak claim in context, and the brief
asks for unsupported claims to be flagged. A writer who wants it out chooses "Leave out of
this draft" on the point (the `omit` role, 2.5).

**D-12. How it is described.**
Options: "a planner for emails and cover letters"; or the wider claim, "the argument and the
receipts behind anything ChatGPT writes for you".
Recommendation: pitch the wide claim and demonstrate the two narrow documents. The mechanism
(structure first, every sentence traceable, nothing invented) is not specific to either. Blocks:
the listing text in S21.

**D-13. Paragraph order and the draft.**
Options: moving a point rewrites every paragraph that moved; or moving keeps the text and only
the order changes.
Recommendation: keep the text. The price is a rule for every writer: no "First", "Second" or
"Finally" (3.3, 3.5).

**D-14. A notes syntax.**
A parser for lines such as "claim:" and "because:" was considered.
Recommendation: leave it out. The model already reads free notes, and nobody writes notes that
way.

## Handing this to the builder

The plan is written to be followed by another model without this conversation. The goal below is
the whole instruction; D-2 (which mode leads) is the only decision left, and it comes after S19.

```text
GOAL: Build the Writing Assistant ChatGPT plugin in /home/yamacake/mig/writing_assistant
(GitHub: ilyaperepelitsa/writing_assistant) by following docs/plans/writing-graph-plugin/
through step S18, so that the owner can test it in ChatGPT before the hackathon on
Thursday 2026-12-10.

READ FIRST, IN FULL: the plan's README.md, then parts 01 to 08 in order. Part 08 (view modes,
version history, sources, the tunnel, the name) was written last and wins where it differs.

HOW: follow 7.1 exactly. Steps in the order of the 7.2 table. Each step's tests first, seen
failing for the right reason. Part 6's strings, counts and offsets are the acceptance data.
Branch wip/writing-graph-plugin. Commit after each step whose check passes, staging only that
step's files. Push the branch after each gate. Do not merge to master (7.1: only after gate 4).

SCOPE: S0 to S18, including S10A, S10B, S17A and S17B. Stop before S19: it needs the owner's
ChatGPT account. After S12, tell the owner once that a first contact in ChatGPT is possible
(4.9, rung 5) and carry on without waiting.

DONE WHEN each item has been run and its output seen, not assumed:
1. Gate 1 (after S10B): `pt services/assistant-api/tests -q` shows a non-zero pass count and no
   skips, then `bash scripts/verify.sh` exits 0.
2. Gate 2 (after S14): the loop of 4.10 works on the dev page; `npm run verify:plugin` passes;
   its screenshots have been opened and looked at.
3. Gate 3 (after S17B): `npm run verify:plugin` passes, and all twenty-four screenshots of 5.13
   and 8.7 (Board, Map, Document, History; both fixtures; light and dark) have been opened and
   looked at. A passing assertion with a broken picture is a failure.
4. S18: `pt services/assistant-api/tests/test_plugin_package.py -q` and vitest pass; the board
   runs in the MCP Apps reference host in all three modes; `scripts/tunnel.sh up` starts the two
   systemd user units and prints an https URL whose /health answers. Then
   `scripts/tunnel.sh down`, because the server has no sign-in (4.11, 8.6).
5. `bash scripts/verify.sh` exits 0 once more at the end.
6. The branch is pushed, and docs/plans/writing-graph-plugin/HANDOVER.md records: how to start,
   check and stop the tunnel and server; each gate's command and counts; the size of board.html;
   every place the plan was wrong and how it was fixed; what S19 needs from the owner (the
   fourteen steps of 6.5, layer 4).

RULES:
- If code and a plan value disagree, decide which is wrong. If it is the plan, fix the plan in
  the same commit and list it in HANDOVER.md. Never loosen an assertion, skip a test or add a
  retry to get past one.
- Synthetic material only (part 6): no real names, companies or documents anywhere.
- Do not edit, or copy code from, the law-firm or ilyadays repositories. Part 1 lists the ideas
  to re-implement.
- No dependency beyond part 1's list (which now includes @xyflow/react and cloudflared).
- Long-lived processes run as systemd user units through scripts/tunnel.sh, never nohup or &.
- No secrets in git or in output.

IF TIME RUNS SHORT: keep the step order. Cut part 8's extras in the order of 8.7, then follow
7.8. A working gate 2 loop in Board mode beats everything half built. Report partial delivery
as "S<n> of S18 done, gates passed: <list>" with the evidence.

AT EACH GATE, REPORT: the commands run, the pass counts, the screenshots looked at, and any plan
errors found.
```

If the session tracks acceptance gates, these names fit the four checks above: `g1-rules`,
`g2-loop`, `g3-modes-history`, `s18-package`.
