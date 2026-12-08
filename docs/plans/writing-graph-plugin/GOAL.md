# Goal for the builder

The builder gets only the short goal below. Everything else it needs is in this file and in
parts 01 to 08. The goal is under 500 characters. Claude Code 2.1.322 accepts up to 4,000
characters for a goal set with `/goal`, and up to 500 for a goal the model proposes itself, so it
fits either way.

## The goal to paste

```text
Build the Writing Assistant ChatGPT plugin in /home/yamacake/mig/writing_assistant by following docs/plans/writing-graph-plugin/GOAL.md, the full brief. Done when each DONE WHEN item there has been run and its output seen: gates 1 to 3 pass with all 24 screenshots looked at, the S18 package and tunnel checks pass, scripts/verify.sh exits 0, and wip/writing-graph-plugin is pushed with HANDOVER.md. Stop before S19.
```

## What to build

Build the Writing Assistant ChatGPT plugin in `/home/yamacake/mig/writing_assistant` (GitHub:
`ilyaperepelitsa/writing_assistant`) by following `docs/plans/writing-graph-plugin/` through step
S18, so that the owner can test it in ChatGPT before the hackathon on Thursday 2026-12-10.

## Read first, in full

The plan's `README.md`, then parts 01 to 08 in order. Part 08 (view modes, version history,
sources, the tunnel, the name) was written last and wins where it differs.

## How

- Follow 7.1 exactly. Take the steps in the order of the 7.2 table.
- Write each step's tests first, and see them fail for the right reason.
- Part 6's strings, counts and offsets are the acceptance data.
- Work on branch `wip/writing-graph-plugin`. Commit after each step whose check passes, staging
  only that step's files. Push the branch after each gate.
- Do not merge to `master`; 7.1 allows that only after gate 4.

## Scope

S0 to S18, including S10A, S10B, S17A and S17B. Stop before S19: it needs the owner's ChatGPT
account. After S12, tell the owner once that a first contact in ChatGPT is possible (4.9, rung 5),
and carry on without waiting.

## Done when

Each item has been run and its output seen, not assumed.

1. **Gate 1** (after S10B): `pt services/assistant-api/tests -q` shows a non-zero pass count and
   no skips, then `bash scripts/verify.sh` exits 0.
2. **Gate 2** (after S14): the loop of 4.10 works on the dev page; `npm run verify:plugin`
   passes; its screenshots have been opened and looked at.
3. **Gate 3** (after S17B): `npm run verify:plugin` passes, and all twenty-four screenshots of
   5.13 and 8.7 have been opened and looked at: Board, Map, Document and History, both fixtures,
   light and dark. A passing assertion with a broken picture is a failure.
4. **S18:**
   - `pt services/assistant-api/tests/test_plugin_package.py -q` and vitest pass;
   - the board runs in the MCP Apps reference host in all three modes;
   - `scripts/tunnel.sh up` starts the two systemd user units and prints an https URL whose
     `/health` answers;
   - then `scripts/tunnel.sh down`, because the server has no sign-in (4.11, 8.6).
5. `bash scripts/verify.sh` exits 0 once more at the end.
6. The branch is pushed, and `docs/plans/writing-graph-plugin/HANDOVER.md` records:
   - how to start, check and stop the tunnel and the server;
   - each gate's command and counts;
   - the size of `board.html`;
   - every place the plan was wrong, and how it was fixed;
   - what S19 needs from the owner: the fourteen steps of 6.5, layer 4.

If the session tracks acceptance gates, these names fit the checks above: `g1-rules`, `g2-loop`,
`g3-modes-history`, `s18-package`.

## Rules

- If code and a plan value disagree, decide which is wrong. If it is the plan, fix the plan in the
  same commit and list the fix in `HANDOVER.md`. Never loosen an assertion, skip a test or add a
  retry to get past one.
- Synthetic material only (part 6): no real names, companies or documents anywhere.
- Do not edit, or copy code from, the law-firm or ilyadays repositories. Part 1 lists the ideas
  to re-implement.
- No dependency beyond part 1's list, which now includes `@xyflow/react` and `cloudflared`.
- Long-lived processes run as systemd user units through `scripts/tunnel.sh`, never `nohup` or
  `&`.
- No secrets in git or in output.

## If time runs short

Keep the step order. Cut part 8's extras in the order of 8.7, then follow 7.8. A working gate 2
loop in Board mode beats everything half built. Report partial delivery as
"S<n> of S18 done, gates passed: <list>", with the evidence.

## At each gate, report

The commands run, the pass counts, the screenshots looked at, and any plan errors found.
