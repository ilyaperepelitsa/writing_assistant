# 6. Demos and verification

This part fixes the two demos down to the character. Every string, count and offset below was
computed on 2026-12-08 by a throwaway script from the source texts in 6.1 and the rules in parts 2
and 3. They are **expected values for code that does not exist yet**. The tests in part 7 assert
them, so a builder who gets a different number has found either a bug or a rule this plan states
badly, and should stop and say which.

What the handover asks for, and where it is shown:

| Asked for | Email | Cover letter |
|---|---|---|
| Edit a supporting point | E2: reword evidence A1 | C3: extend evidence B1 |
| Regenerate | "Update draft": 1 paragraph rewritten, 4 unchanged | the same |
| Verify the draft | the other paragraphs are identical strings | the same |
| Verify the source links | click the sentence: point, evidence, exact source words | the same |
| A missing-support case | E3: point C has nothing behind it; two details missing | C2: requirement R3 has no point; a suggestion with no source |

## 6.1 Synthetic material

Everything here is invented: the people (Sam, Dana Okafor, Maya Chen), the companies (Northwind
Freight, Halden Energy, Brightline Logistics, Corvid Analytics) and the system ("Atlas"). No real
data, no client material, nothing from the law-firm repository.

Each source ends with one newline. The lengths and hashes are of the exact text, UTF-8.

**Cutover notes** (`kind: notes`, label "Cutover notes"; 426 characters; sha256
`20040c2095ef54745832a945d715762c7709ba4298a6120ed828be0316b1b23c`)

```text
Atlas cutover notes, 7 December
- Reconciliation test run on 4 December: 11 of 38 merchant accounts still fail reconciliation.
- Vendor says the ledger fix ships on 9 January. No earlier build is available.
- If we cut over on 14 January with failing accounts, finance has to reconcile by hand. Last time that took 6 working days.
- Support has no trained cover for the week of 11 January.
- New date we can hold: 28 January.
```

**Job posting** (`kind: job_posting`, label "Job posting"; 348 characters; sha256
`5a1e8d48be322b9e3fb8f35ba87cde8d8efea6dd3b986a39176383a710b6b387`)

```text
Senior Data Engineer, Halden Energy
What you will do
- Own the batch and streaming pipelines that feed our grid forecasting models.
- Cut data delivery times for the forecasting team.
What we need
- 5+ years building production data pipelines.
- Hands-on experience with Spark and Airflow.
- Experience leading a small team or mentoring engineers.
```

**Resume** (`kind: resume`, label "Resume"; 302 characters; sha256
`1a562da4809bf12eee5b521cd3cd146e5434eacbcf785f51ab28bb998ae6955a`)

```text
Maya Chen
Data Engineer, Brightline Logistics, 2019 to 2026
- Rebuilt the nightly routing pipeline in Spark; runtime fell from 6 hours to 50 minutes.
- Moved 120 scheduled jobs from cron to Airflow.
- Mentored 4 junior engineers; two were promoted to mid-level.
Analyst, Corvid Analytics, 2017 to 2019
```

The quotes the demos use. Each `exact` occurs once in its source, so no prefix or suffix is
needed. The locator is what `resolve_locator` accepts and what the trace shows.

| Source | Locator | Exact words |
|---|---|---|
| Cutover notes | `chars:73-125` | 11 of 38 merchant accounts still fail reconciliation |
| Cutover notes | `chars:141-174` | the ledger fix ships on 9 January |
| Cutover notes | `chars:295-329` | Last time that took 6 working days |
| Cutover notes | `chars:333-388` | Support has no trained cover for the week of 11 January |
| Job posting | `chars:199-242` | 5+ years building production data pipelines |
| Job posting | `chars:246-288` | Hands-on experience with Spark and Airflow |
| Job posting | `chars:292-346` | Experience leading a small team or mentoring engineers |
| Resume | `chars:10-59` | Data Engineer, Brightline Logistics, 2019 to 2026 |
| Resume | `chars:109-148` | runtime fell from 6 hours to 50 minutes |
| Resume | `chars:152-197` | Moved 120 scheduled jobs from cron to Airflow |
| Resume | `chars:201-260` | Mentored 4 junior engineers; two were promoted to mid-level |

Facts about the sources that the tests rely on. They are deliberate.

- "January" occurs four times in the notes, at 167, 230, 381 and 417. It is the ambiguous quote.
  With the prefix "week of 11 " it resolves to `chars:381-388`.
- The word "customers" does not occur in the notes. Nothing in the notes supports point C.
- "team of 6" does not occur in the resume. It is the invented quote.
- Number tokens in the notes: 4, 6, 7, 9, 11, 14, 28, 38. In the resume: 4, 6, 50, 120, 2017,
  2019, 2026. A test for a wrong number must use one outside the set: "5 working days" works,
  "7 working days" would not, because "7 December" is in the notes.
- Friday 18 December 2026 is a real Friday. The January dates are given without weekdays.

## 6.2 The two fixtures

Files `services/assistant-api/writing_graph_mcp/fixtures/email_atlas.json` and
`cover_letter_halden.json`. Each is a `CreatePayload` (3.1). `"text"` holds the source from 6.1
exactly, with `\n` line ends and the final newline. Fixtures are loaded with
`create_graph(payload, channel="model")`, because they stand in for what ChatGPT sends: evidence
with no quote is therefore stored `unconfirmed`, as it would be in the product.

```json
{
  "doc_type": "email",
  "title": "Move the Atlas cutover to 28 January",
  "reader": "Dana Okafor, VP Operations",
  "sources": [
    {"ref": "notes", "label": "Cutover notes", "kind": "notes", "text": "<6.1, Cutover notes>"}
  ],
  "main_point": "We should move the Atlas cutover from 14 January to 28 January.",
  "points": [
    {"ref": "A", "text": "The billing data is not ready for a 14 January cutover.",
     "evidence": [
       {"ref": "A1",
        "text": "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation.",
        "quote": {"source": "notes", "exact": "11 of 38 merchant accounts still fail reconciliation"}},
       {"ref": "A2", "text": "The vendor's ledger fix ships on 9 January.",
        "quote": {"source": "notes", "exact": "the ledger fix ships on 9 January"}}
     ]},
    {"ref": "B", "text": "Cutting over on the original date would cost more than waiting.",
     "evidence": [
       {"ref": "B1", "text": "The last manual reconciliation took finance 6 working days.",
        "quote": {"source": "notes", "exact": "Last time that took 6 working days"}}
     ],
     "gaps": [{"ref": "G1", "label": "cost of delay", "question": "What would two more weeks cost?"}]},
    {"ref": "C", "text": "Customers will not notice the delay."}
  ],
  "ask": {"text": "Please approve the 28 January date."},
  "style": {"target_words": {"min": 80, "max": 140}},
  "greeting": "Hi Dana,",
  "sign_off": "Thanks,\nSam"
}
```

```json
{
  "doc_type": "cover_letter",
  "title": "Senior Data Engineer, Halden Energy",
  "reader": "Hiring manager, Halden Energy",
  "sources": [
    {"ref": "posting", "label": "Job posting", "kind": "job_posting", "text": "<6.1, Job posting>"},
    {"ref": "resume", "label": "Resume", "kind": "resume", "text": "<6.1, Resume>"}
  ],
  "requirements": [
    {"ref": "R1", "text": "5+ years building production data pipelines.",
     "quote": {"source": "posting", "exact": "5+ years building production data pipelines"}},
    {"ref": "R2", "text": "Hands-on experience with Spark and Airflow.",
     "quote": {"source": "posting", "exact": "Hands-on experience with Spark and Airflow"}},
    {"ref": "R3", "text": "Experience leading a small team or mentoring engineers.",
     "quote": {"source": "posting", "exact": "Experience leading a small team or mentoring engineers"}}
  ],
  "main_point": "I am a strong fit for the Senior Data Engineer role at Halden Energy.",
  "main_point_gaps": [{"ref": "G1", "label": "why Halden", "question": "Why this company?"}],
  "points": [
    {"ref": "A", "text": "I have spent seven years building production data pipelines.",
     "addresses": ["R1"],
     "evidence": [
       {"ref": "A1", "text": "I have been a data engineer at Brightline Logistics since 2019.",
        "quote": {"source": "resume", "exact": "Data Engineer, Brightline Logistics, 2019 to 2026"}}
     ]},
    {"ref": "B", "text": "I have used Spark and Airflow on the pipelines I own.",
     "addresses": ["R2"],
     "evidence": [
       {"ref": "B1",
        "text": "I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes.",
        "quote": {"source": "resume", "exact": "runtime fell from 6 hours to 50 minutes"}},
       {"ref": "B2", "text": "I moved 120 scheduled jobs from cron to Airflow.",
        "quote": {"source": "resume", "exact": "Moved 120 scheduled jobs from cron to Airflow"}},
       {"ref": "B3", "text": "I mentored 4 junior engineers, and two were promoted to mid-level.",
        "quote": {"source": "resume",
                  "exact": "Mentored 4 junior engineers; two were promoted to mid-level"}},
       {"ref": "B4", "text": "I led a team of 6 engineers."}
     ]}
  ],
  "ask": {"text": "I would welcome a conversation about how I can help your forecasting team."},
  "style": {"target_words": {"min": 100, "max": 160},
            "words_per_sentence": {"min": 6, "max": 24},
            "sentences_per_paragraph": {"min": 1, "max": 5}},
  "greeting": "Dear Hiring Manager,",
  "sign_off": "Sincerely,\nMaya Chen"
}
```

The style each graph ends up with (profile defaults from 2.7, then the fixture's overrides):

| Setting | Email | Cover letter |
|---|---|---|
| `target_words` | 80 to 140 (fixture) | 100 to 160 (fixture; a short letter, so the demo fits a screen) |
| `paragraphs_max` | 6 | 6 |
| `sentences_per_paragraph` | 1 to 4 | 1 to 5 (fixture; the profile default is 2 to 5) |
| `words_per_sentence` | 6 to 24 | 6 to 24 (fixture; the profile default is 8 to 26) |
| `support_per_point` | 1 to 3 | 1 to 3 |
| `person` | profile default | profile default |

What creation adds on its own: for the email, the gap "deadline" on the ask, question "By when do
you need an answer?", `producer="system"`. For the cover letter, nothing.

Node ids are generated, so tests never hard-code one. They read ids from `created` (ref to id) and
find the system gap by its label. Paragraph ids follow: `p_<id of A>`, and so on. Below, `p_A`
means "the paragraph owned by the node whose ref is A".

## 6.3 Email: ask a VP to move a date

Sam writes to Dana Okafor to get a cutover moved by two weeks. The notes back two of Sam's three
reasons. The third is a hope.

### The graph

```text
 main point  We should move the Atlas cutover from 14 January to 28 January.
   |
   +-- A  The billing data is not ready for a 14 January cutover.               backed
   |      +-- A1  In the 4 December test run, 11 of 38 merchant accounts...     quoted, notes 73-125
   |      +-- A2  The vendor's ledger fix ships on 9 January.                   quoted, notes 141-174
   +-- B  Cutting over on the original date would cost more than waiting.       backed
   |      +-- B1  The last manual reconciliation took finance 6 working days.   quoted, notes 295-329
   |      +-- gap "cost of delay"  What would two more weeks cost?
   +-- C  Customers will not notice the delay.                                  bare
   |
   +--> ask  Please approve the 28 January date.
              +-- gap "deadline"  By when do you need an answer?                added by the server
```

10 nodes (main point, ask, 3 points, 3 evidence, 2 gaps), 9 edges (6 `supports`, 2 `needs`,
1 `leads_to`), 1 source, version 1.

| Node | Becomes | Support marks and words |
|---|---|---|
| main point | Opening paragraph | |
| A | Paragraph 2 of 5 | ● ● "2 pieces" |
| A1, A2 | One sentence in paragraph 2 | |
| B | Paragraph 3 of 5 | ● ◌ "1 piece, 1 missing" |
| B1 | One sentence in paragraph 3 | |
| gap "cost of delay" | Placeholder in paragraph 3 | |
| C | Paragraph 4 of 5 | ○ "nothing yet" |
| ask | Closing paragraph | ◌ "1 missing" |
| gap "deadline" | Placeholder in paragraph 5 | |

### E1. What the writer sees first

Version 1, draft in step with the graph, written by the plain writer. Seven blocks joined by a
blank line; 516 characters.

| # | Paragraph | Chars | Words | Text |
|---|---|---|---|---|
| | `p_greeting` | 0-8 | 2 | `Hi Dana,` |
| 1 | `p_<main point>` | 10-73 | 12 | `We should move the Atlas cutover from 14 January to 28 January.` |
| 2 | `p_A` | 75-258 | 33 | `The billing data is not ready for a 14 January cutover. In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation. The vendor's ledger fix ships on 9 January.` |
| 3 | `p_B` | 260-408 | 24 | `Cutting over on the original date would cost more than waiting [missing: cost of delay]. The last manual reconciliation took finance 6 working days.` |
| 4 | `p_C` | 410-446 | 6 | `Customers will not notice the delay.` |
| 5 | `p_<ask>` | 448-503 | 8 | `Please approve the 28 January date [missing: deadline].` |
| | `p_signoff` | 505-516 | 2 | `Thanks,\nSam` |

- Body words: 83 (the greeting and sign-off are not counted). The length bar reads "83 words" and
  "aiming for 80 to 140". No planned tick: the draft is in step.
- Sentences: 8, with 12, 11, 14, 8, 15, 9, 6 and 8 words. The rhythm strip has 8 bars and reads
  "8 sentences, 6 to 15 words".
- Word counting is `count_words`: a token counts if it holds a letter or a digit, so `[missing:`
  and `delay].` each count as one.
- Findings: 1 problem, 2 open, 0 hints.

  | Code | Severity | On | Message |
  |---|---|---|---|
  | `no_support` | problem | C | Nothing backs this yet. |
  | `open_gap` | open | gap "cost of delay" | Missing: cost of delay. What would two more weeks cost? |
  | `open_gap` | open | gap "deadline" | Missing: deadline. By when do you need an answer? |

- The card's findings line: "1 point has nothing behind it. 2 details are missing." Its second
  action is "Copy draft".
- In the draft pane the sentence in paragraph 4 carries the problem mark, and the two placeholders
  are pills reading "cost of delay" and "deadline".
- Clicking the greeting shows "Fixed line from Style." Clicking the sentence in paragraph 4 shows
  point C and "Nothing backs this yet." Neither pretends to a source.

### E2. Edit a supporting point, update, check

The writer thinks A1 reads badly and rewords it on the board.

1. Click A1's text, type, press Enter. The board sends
   `board_edit(session_id, expected_version=1, changes=[{op: "edit", id: <A1>, text: "On 4 December, 11 of 38 merchant accounts failed the reconciliation test."}])`.
2. Result: version 2. A1 keeps its quote, its locator and basis `quoted` (2.6). The numbers 4, 11
   and 38 are all in the notes, so there is no `number_not_in_source` hint.
3. `draft_status`: `out_of_date`; `p_A` is `stale`, the other four are `fresh`. Paragraph 2 in the
   draft pane shows "Out of date. Update draft to rewrite this paragraph." The primary button
   reads "Update draft" with the count 1. The length bar reads "83 words, 81 after update" and
   draws the tick at 81.
4. Press "Update draft": `update_draft(session_id, expected_version=2, scope="stale")`.
5. Result: `changed == [p_A]`, `kept` has the other four ids, `removed == []`, `rejected == []`,
   `words == 81`. Toast: "Draft updated. 1 paragraph rewritten, 4 unchanged."

The draft after the update, 506 characters:

| # | Chars | Words | Text |
|---|---|---|---|
| | 0-8 | 2 | unchanged |
| 1 | 10-73 | 12 | unchanged |
| 2 | 75-248 | 31 | `The billing data is not ready for a 14 January cutover. On 4 December, 11 of 38 merchant accounts failed the reconciliation test. The vendor's ledger fix ships on 9 January.` |
| 3 | 250-398 | 24 | unchanged text, new offsets |
| 4 | 400-436 | 6 | unchanged text, new offsets |
| 5 | 438-493 | 8 | unchanged text, new offsets |
| | 495-506 | 2 | unchanged text, new offsets |

What to check, and each is one assertion:

- **Only what changed was rewritten.** The six other blocks are the same strings as in E1, compared
  with `==`. Their offsets moved by 10, and every stored selector still returns its sentence when
  sliced from the new text.
- **The revision moved.** `revision_id` is new, `graph_draft.graph_version == 2`,
  `session.source_markdown` equals the new text, and annotations were cleared.
- **"Show changes"** marks one sentence: the old A1 sentence struck through, the new one added.
- **The source link survived.** Click the new sentence (characters 131-204; its link phrase, the
  sentence without the full stop, is 131-203). `trace_sentence` returns:

  | Field | Value |
  |---|---|
  | paragraph | "Paragraph 2 of 5" |
  | node | point A, "The billing data is not ready for a 14 January cutover." |
  | evidence | A1, basis `quoted`, phrase "On 4 December, 11 of 38 merchant accounts failed the reconciliation test" |
  | quote: source label | Cutover notes |
  | quote: locator | `chars:73-125` |
  | quote: exact | 11 of 38 merchant accounts still fail reconciliation |
  | quote: before | `Atlas cutover notes, 7 December\n- Reconciliation test run on 4 December: ` |
  | quote: after | `.\n- Vendor says the ledger fix ships on 9 January. No earlier build is available` |
  | added words | none |
  | writer | plain |

  The trace panel shows the writer's sentence and the source's words one above the other, with the
  quoted words highlighted inside their line of the notes.

One more check belongs here because it is the reason paragraph order is not in the fingerprint
(D-13): move point B above point A (`move` with `first` or `after`). The board says "Paragraph
order changed", `draft_status` is `reordered`, no paragraph is `stale`, and after the update the
draft holds the same seven strings in the new order, still 506 characters.

### E3. The missing-support case

At E1 the product already shows three kinds of "missing", and treats them differently:

| What is missing | How it shows | Why it is not hidden |
|---|---|---|
| Point C has nothing behind it | Problem colour on the point and on its sentence; "nothing yet"; counted in the card line | The claim is written and flagged so the writer sees it in context (D-11). |
| What two more weeks would cost | A socket under B asking "What would two more weeks cost?"; a pill in paragraph 3 | The writer said what is missing. The draft keeps the hole visible. |
| The deadline | A socket under the ask; a pill in the closing | The server added it: an ask without a date is the commonest gap in a decision email. |

What must **not** happen: the model fills any of the three from nowhere. Two automated checks and
one manual one:

- A model call that adds evidence under C with the quote "customers were told in November" comes
  back with the issue `quote_not_found`. The node is stored `unconfirmed`, is not written, and the
  board shows it in a "Suggested by ChatGPT" socket. C moves from `bare` to `open`.
- A model call that quotes "January" comes back with `quote_ambiguous`.
- In ChatGPT (step S19), ask "find support for point 3". The expected behaviour, from the skill, is
  that the model says the notes do not mention customers and adds a gap or asks. This cannot be
  asserted by a test here; it is watched and written down.

Now the writer fixes it on the board. Three edits, then one update:

1. Reword C. `edit` on C: "Support cannot cover a 14 January cutover." Version 3. `p_C` is stale.
   C is still `bare`.
2. Open "Sources", select "Support has no trained cover for the week of 11 January", choose "Quote
   from a source" on C. The board sends `add_evidence` with that text, `supports: [<C>]` and the
   quote with the prefix and suffix around the selection. Version 4. The quote resolves to
   `chars:333-388`. C is `backed`.
3. Type into the "deadline" socket: "I need your answer by Friday 18 December so we can rebook the
   vendor." The board sends `fill_gap`. Version 5. The gap becomes evidence with the same id,
   basis `stated` (the writer typed it), supporting the ask. `p_<ask>` is stale.
4. The length bar reads "81 words, 105 after update". Press "Update draft". Toast: "Draft updated.
   2 paragraphs rewritten, 3 unchanged."

The draft, 619 characters:

| # | Chars | Words | Text |
|---|---|---|---|
| | 0-8 | 2 | `Hi Dana,` |
| 1 | 10-73 | 12 | unchanged |
| 2 | 75-248 | 31 | unchanged from E2 |
| 3 | 250-398 | 24 | unchanged (the "cost of delay" pill stays) |
| 4 | 400-499 | 18 | `Support cannot cover a 14 January cutover. Support has no trained cover for the week of 11 January.` |
| 5 | 501-606 | 20 | `Please approve the 28 January date. I need your answer by Friday 18 December so we can rebook the vendor.` |
| | 608-619 | 2 | `Thanks,\nSam` |

- Body words 105; 10 sentences with 12, 11, 12, 8, 15, 9, 7, 11, 6 and 14 words.
- Findings: 0 problems, 1 open (`open_gap` "cost of delay"), 0 hints. The card line: "1 detail is
  missing." The draft is honest about the one thing Sam still does not know.
- Trace of the new sentence in paragraph 4 (characters 443-499): point C, the new evidence, basis
  `quoted`, "Cutover notes", `chars:333-388`, exact "Support has no trained cover for the week of
  11 January".
- Trace of the deadline sentence: the ask, the filled detail, basis `stated`, shown as "You said
  this". No source is claimed.

## 6.4 Cover letter: three requirements, two answered

Maya Chen applies for Senior Data Engineer at Halden Energy. Her resume backs two of the
posting's three needs. The model has filed the mentoring line under the wrong point and has
offered one sentence that is not in the resume at all.

### The graph

```text
 Role requirements (from the job posting)
   R1  5+ years building production data pipelines.                 answered by A
   R2  Hands-on experience with Spark and Airflow.                  answered by B
   R3  Experience leading a small team or mentoring engineers.      unanswered

 main point  I am a strong fit for the Senior Data Engineer role at Halden Energy.
   |   +-- gap "why Halden"  Why this company?
   |
   +-- A  I have spent seven years building production data pipelines.      addresses R1, backed
   |      +-- A1  I have been a data engineer at Brightline Logistics...    quoted, resume 10-59
   +-- B  I have used Spark and Airflow on the pipelines I own.             addresses R2, backed
   |      +-- B1  I rebuilt the nightly routing pipeline in Spark and...    quoted, resume 109-148
   |      +-- B2  I moved 120 scheduled jobs from cron to Airflow.          quoted, resume 152-197
   |      +-- B3  I mentored 4 junior engineers, and two were promoted...   quoted, resume 201-260
   |      +-- B4  I led a team of 6 engineers.                              unconfirmed, no quote
   |
   +--> close  I would welcome a conversation about how I can help your forecasting team.
```

13 nodes (main point, close, 3 requirements, 2 points, 5 evidence, 1 gap), 11 edges (7
`supports`, 2 `addresses`, 1 `needs`, 1 `leads_to`), 2 sources, version 1. The email profile's
deadline gap is not added: a cover letter's close needs no date.

| Node | Becomes | Support marks and words |
|---|---|---|
| main point | Opening paragraph | |
| gap "why Halden" | Placeholder in paragraph 1 | |
| A | Paragraph 2 of 4 | ● "1 piece" |
| B | Paragraph 3 of 4 | ● ● ● ◌ "3 pieces, 1 to confirm" |
| B1, B2, B3 | One sentence in paragraph 3 | |
| B4 | Waiting for you to confirm | |
| R1 | Answered in paragraph 2 | |
| R2 | Answered in paragraph 3 | |
| R3 | Not answered yet | |
| close | Closing paragraph | |

### C1. What the writer sees first

Six blocks, 604 characters.

| # | Paragraph | Chars | Words | Text |
|---|---|---|---|---|
| | `p_greeting` | 0-20 | 3 | `Dear Hiring Manager,` |
| 1 | `p_<main point>` | 22-113 | 17 | `I am a strong fit for the Senior Data Engineer role at Halden Energy [missing: why Halden].` |
| 2 | `p_A` | 115-239 | 20 | `I have spent seven years building production data pipelines. I have been a data engineer at Brightline Logistics since 2019.` |
| 3 | `p_B` | 241-506 | 49 | `I have used Spark and Airflow on the pipelines I own. I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes. I moved 120 scheduled jobs from cron to Airflow. I mentored 4 junior engineers, and two were promoted to mid-level.` |
| 4 | `p_<close>` | 508-582 | 13 | `I would welcome a conversation about how I can help your forecasting team.` |
| | `p_signoff` | 584-604 | 3 | `Sincerely,\nMaya Chen` |

- Body words 99. Eight sentences with 17, 9, 11, 11, 18, 9, 11 and 13 words.
- B4 is not in the draft. "I led a team of 6 engineers." appears nowhere in the 604 characters.
- Findings: 1 problem, 2 open, 1 hint.

  | Code | Severity | On | Message |
  |---|---|---|---|
  | `requirement_unaddressed` | problem | R3 | No point answers this yet. |
  | `unconfirmed_evidence` | open | B4 | ChatGPT suggested this. Confirm it or remove it. |
  | `open_gap` | open | gap "why Halden" | Missing: why Halden. Why this company? |
  | `length_under` | hint | draft | 99 words; the style asks for 100 to 160. |

- The card line: "1 requirement has no answer yet. 1 detail is missing. 1 suggestion is waiting
  for you." The length bar reads "99 words, 1 under".
- The requirement lane shows R1 and R2 joined to their points and R3 with an empty mark, "No point
  answers this yet." and "+ Add a point".

### C2. The missing-support case

Two different failures are on screen, and the product treats them differently on purpose.

**R3 has no point.** The letter says nothing about mentoring as a strength, although the resume
has the line. The fix is the writer's, in three board edits:

1. "+ Add a point" on R3's row, type "I already mentor the engineers around me." The board sends
   `add_point` with `parent: <main point>` and `addresses: [<R3>]`. Version 2. There is a new
   paragraph, `p_C`, with status `new` and label "Paragraph 4 of 5". R3 is `claimed`, not
   `answered`: C is `bare`, so the problem moves from the requirement to the point
   (`no_support` on C). Paragraphs A and B are relabelled "of 5" and are **not** out of date:
   labels are not part of the fingerprint.
2. Open B3's row menu, "Move under…", choose C. The board sends `move` with `to: <C>`. Version 3.
   C is `backed`, R3 is `answered` and reads "Answered in paragraph 4". `p_B` is stale.

**B4 has no source.** "I led a team of 6 engineers." is not in the resume. It was never written,
it never counted as support, and the board shows it as "Suggested by ChatGPT" with "Confirm" and
"Remove". If Maya did lead a team of six, "Confirm" makes it hers (`stated`, "You said this"). In
the demo she did not:

3. "Remove" on B4. The board sends `remove`. Version 4. No paragraph changes status, because
   unconfirmed evidence is in no paragraph.
4. The length bar reads "99 words, 106 after update". Press "Update draft". Toast: "Draft updated.
   2 paragraphs rewritten, 3 unchanged."

The draft, 647 characters:

| # | Chars | Words | Text |
|---|---|---|---|
| | 0-20 | 3 | unchanged |
| 1 | 22-113 | 17 | unchanged |
| 2 | 115-239 | 20 | unchanged |
| 3 | 241-439 | 38 | `I have used Spark and Airflow on the pipelines I own. I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes. I moved 120 scheduled jobs from cron to Airflow.` |
| 4 | 441-549 | 18 | `I already mentor the engineers around me. I mentored 4 junior engineers, and two were promoted to mid-level.` |
| 5 | 551-625 | 13 | unchanged text, new offsets |
| | 627-647 | 3 | unchanged text, new offsets |

- Body words 106, in range. Nine sentences with 17, 9, 11, 11, 18, 9, 7, 11 and 13 words.
- Findings: 0 problems, 1 open (`open_gap` "why Halden"), 0 hints. Card line: "1 detail is
  missing."
- Trace of the mentoring sentence (characters 483-549): point C, evidence B3, basis `quoted`,
  "Resume", `chars:201-260`, exact "Mentored 4 junior engineers; two were promoted to mid-level",
  and under "Role requirements": R3 with its own quote from the job posting, `chars:292-346`.
  One click joins a sentence of the letter to a line of the resume and a line of the posting.
  That is the cover-letter half of the brief.

### C3. Edit a supporting point, update, check

1. Edit B1 on the board: "I rebuilt the nightly routing pipeline in Spark and cut its runtime
   from 6 hours to 50 minutes, so the routing team had results before the morning shift."
   Version 5. The quote and basis stay. `p_B` is stale. The bar reads "106 words, 116 after
   update".
2. "Update draft". Toast: "Draft updated. 1 paragraph rewritten, 4 unchanged."

The draft is 705 characters. Paragraph 3 is 241-497 and 48 words:

```text
I have used Spark and Airflow on the pipelines I own. I rebuilt the nightly routing pipeline in Spark and cut its runtime from 6 hours to 50 minutes, so the routing team had results before the morning shift. I moved 120 scheduled jobs from cron to Airflow.
```

The other blocks are the C2 strings at 0-20, 22-113, 115-239, 499-607, 609-683 and 685-705.

- Body words 116. Nine sentences with 17, 9, 11, 11, 28, 9, 7, 11 and 13 words.
- One hint appears: `sentence_out_of_range`, "28 words; the style asks for 6 to 24." The rhythm
  strip reads "9 sentences. 1 is longer than 24 words." and draws that bar hollow. Nothing turns
  red: it is the writer's sentence and the writer's choice.
- Trace of the B1 sentence (characters 295-448): point B, evidence B1, basis `quoted`, "Resume",
  `chars:109-148`, exact "runtime fell from 6 hours to 50 minutes", before
  `htline Logistics, 2019 to 2026\n- Rebuilt the nightly routing pipeline in Spark; `, after
  `.\n- Moved 120 scheduled jobs from cron to Airflow.\n- Mentored 4 junior engineers`; and R2,
  "Hands-on experience with Spark and Airflow", from the job posting.

This step is also where the product's limit is plainest, so the demo says it out loud. The quote
proves that "runtime fell from 6 hours to 50 minutes" is in the resume. It does not prove the
clause Maya added about the morning shift. The trace shows her sentence above the resume's words,
and she can see for herself that the second half is hers. The product checks presence, not
entailment (2.6), and never says "well supported".

## 6.5 How it is verified

Four layers, cheapest first. A layer is run when the code under it changes, not on every edit.

| Layer | What it proves | Command | Needs |
|---|---|---|---|
| 1. Graph tests | The rules of parts 2 and 3, and every number in 6.3 and 6.4 | `$PY -m pytest services/assistant-api/tests/test_graph_demo.py` (or one of the files below) | Python only |
| 2. Server tests | The thirteen tools over JSON-RPC: schemas, results, errors, annotations, the board resource | `$PY -m pytest services/assistant-api/tests/test_mcp_server.py` | `pip install -e "services/assistant-api[plugin]"` |
| 3. Board check | The board draws the fixtures correctly in all three modes, and the E2 loop and history work in a real browser | `python3 scripts/check-widget.py`, then look at the twenty-four screenshots | a built board, Chromium |
| 4. In ChatGPT | The host does what the documentation says | by hand, the script below | a tunnel, a ChatGPT account with developer mode |

`$PY` is `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1 PYTHONPATH="$PWD/services/assistant-api" python3`, the
form the repository already uses. `npm run verify:plugin` runs layers 1 to 3 plus typecheck and
the widget's unit tests. The existing gate, `bash scripts/verify.sh`, is run once per stable
candidate, not per step.

A layer has passed only when its tests were selected **and run**: the pytest summary shows a
non-zero passed count and no skips for the files named. Zero collected, all skipped, or a board
check that found no board are failures.

### Layer 1: the tests, by file

All under `services/assistant-api/tests/`. Names are the behaviours; a builder may split them
further but not drop one.

| File | Tests |
|---|---|
| `test_graph_rules.py` | both fixtures build and pass `validate_graph`; a sixth top-level point is `too_many_threads`; a cycle is `cycle`; a child of a child is `too_deep`; a gap with two owners is `gap_owner`; the main point and the ask cannot be removed (`cannot_remove_required`); a role the kind does not allow is `role_not_allowed`; a session JSON written before this change still loads, with `graph` and `graph_draft` empty |
| `test_graph_evidence.py` | each quote in 6.1 resolves to its locator; "January" is `quote_ambiguous`; "January" with the prefix "week of 11 " resolves to 381-388; "team of 6" is `quote_not_found`; a quote survives a save and load unchanged; a stored quote whose source text was altered is `quote_invalid`; model evidence with no quote is `unconfirmed`; board evidence with no quote is `stated`; "5 working days" on B1 gives `number_not_in_source`, "6 working days" does not; "4" is not found inside "14" |
| `test_graph_ops.py` | the version goes up by one per accepted change set; a stale `expected_version` fails with `version_conflict: expected 1, current 2`; a change set with one bad change changes nothing; a ref made in a change set can be used later in the same set; `fill_gap` keeps the node id and turns `needs` into `supports`; `confirm` from the model channel is `not_allowed_here`; editing quoted evidence keeps quote and basis; a model edit of `stated` evidence makes it `unconfirmed`; `remove` with `detach` and with `delete`; 21 changes is `too_many_changes` |
| `test_graph_findings.py` | the E1, E3, C1, C2 and C3 finding tables above, code by code; `no_support` is not doubled by `support_below_target`; a point holding only a gap is `open`, not `bare`; R3 is `unanswered`, then `claimed`, then `answered`; `summarise` gives the per-code counts the card needs |
| `test_graph_compose.py` | the outline of each fixture: paragraph owners, order, unit roles, "becomes" labels from the tables above; unconfirmed, omitted and unplaced nodes are in no paragraph; `planned_words` equals the plain draft's word count (83, then 81 and 105; 99, then 106 and 116); the plain writer's output passes `validate_composed`; the validator rejects, one test each: a number not in the unit (`number_not_backed`), a phrase not in the sentence (`phrase_not_found`), a link to evidence of another paragraph (`link_not_connected`), a dropped placeholder (`placeholder_missing`), a missing unit (`unit_missing`); `outline_to_content_plan` yields a valid `ContentPlan` |
| `test_graph_draft.py` | `assemble` offsets: every paragraph and sentence slice equals its text; the fingerprint ignores order and labels; `draft_status` after each kind of edit; `regenerate` keeps fresh paragraphs byte for byte; a rejected paragraph keeps its old text and stays stale; `trace_sentence` by id and by text; a draft edited through the web app's `PUT` marks its sentences `link_lost` and an update restores them |
| `test_graph_demo.py` | E1, E2, the reorder, E3, C1, C2, C3 through `graph/service.py`, asserting the exact paragraph strings, character offsets, word and sentence counts, versions, `changed` and `kept`, findings and traces of 6.3 and 6.4 |
| `test_api.py` (existing, two added) | `test_session_put_preserves_graph_and_draft_map`; the `history_seq` test of S10A |
| `test_graph_history.py` | the row of 8.7: checkpoints, compare, restore, names, the orphan line |
| `test_graph_sources.py` | the row of 8.7: "Copy with sources" and `source_use` |
| `test_primitives.py` | `models.py` re-exports `new_id`, `now_iso` and `TextSelector` from `primitives.py` as the same objects |
| `test_graph_service.py` | a session stored before this change loads with no graph; `create_graph` stores version 1 with a draft in step; two changes with the same `expected_version` give one success and one `version_conflict`; `update_draft` sets `source_markdown` and a new `revision_id`; `load_board` agrees with the graph |
| `test_mcp_server.py` | see below |
| `test_openai_composer.py` | request shape against a fake `httpx`; strict schema; one retry, then plain fallback with `composer_fell_back` |
| `test_plugin_package.py` | `plugin.json` and `mcp.json` parse; the interface limits of 4.8; the skill, `agents/openai.yaml` and the server instructions name the same tools |

The donor repositories' test names are mirrored where 01 says so: "exact quote preserved through
a round trip" and "tampered payload fails closed" in `test_graph_evidence.py`, "stale projection
is rebuilt" in `test_graph_draft.py`.

### Layer 2: the server tests

`test_mcp_server.py` drives `build_app(settings)` through Starlette's `TestClient` with `POST
/mcp` only (never `GET /mcp`, which is a stream and hangs a test client), a temporary data
directory and an allowed host. One request per call; no `initialize` is needed in stateless mode
(probe A).

- `tools/list`: exactly thirteen tools; the names of 4.4; the board-only pair carry
  `_meta.ui.visibility == ["app"]`; `open_writing_graph` carries the resource URI under both keys;
  the annotation hints match the table in 4.4; every tool that returns a model has an output
  schema.
- `resources/read` of `ui://writing-graph/v1/board.html`: MIME type
  `text/html;profile=mcp-app`, non-empty text. This test builds the board first or fails; under
  `verify:plugin` it may not skip.
- The E2 loop over the wire: `create_writing_graph` with the email fixture, `board_edit`,
  `update_draft`. Assert `structuredContent.update.changed` has one id, `kept` has four, and
  `structuredContent.text` equals the E2 draft.
- `trace_sentence` with `text="11 of 38"` returns the A1 quote and "Cutover notes".
- Errors: an unknown session gives `isError` and a text containing `unknown_session:`; a stale
  version gives `version_conflict:`; `confirm` through `change_writing_graph` is refused.
- The invented quote: `add_to_writing_graph` with the "customers were told in November" quote
  returns `issues[0].code == "quote_not_found"` and the node's basis is `unconfirmed`.
- `submit_draft`: a paragraph that adds "12" to paragraph 2 is rejected with `number_not_backed`
  and the stored text does not change; a clean paragraph is accepted with `writer == "host"`;
  a paragraph id that is up to date and not plain is refused.
- Server instructions: one assertion that `initialize` returns the text of `instructions.py`.
  This is the unprobed item from 4.3; if it fails, the instructions move into the tool
  descriptions and 4.7 is corrected.
- A Host header not on the allowed list is refused (421).
- History, modes and sources over the wire: the server checks of 8.7.

### Layer 3: the board check

`scripts/check-widget.py` is specified in 5.13. With this part's values its assertions are:

| Where | Assertion (`text_content()`) |
|---|---|
| Email, every size and theme | the main point's text; 3 thread rails; "nothing yet" on point 3; pills "cost of delay" and "deadline"; "83 words"; 8 rhythm bars; "1 point has nothing behind it. 2 details are missing." |
| Cover letter, every size and theme | the R3 text with "No point answers this yet."; a "Suggested by ChatGPT" socket holding "I led a team of 6 engineers."; "99 words"; that sentence absent from the draft pane |
| Email, 1280 by 800, behaviour | after the E2 edit and "Update draft": paragraph 2 equals the E2 string, paragraphs 1, 3, 4 and 5 equal their E1 strings, the toast reads "Draft updated. 1 paragraph rewritten, 4 unchanged."; clicking the sentence with "11 of 38" shows "11 of 38 merchant accounts still fail reconciliation" and "Cutover notes"; after filling the deadline and updating, no pill reads "deadline" |
| Map, Document, History | the eight screenshots and assertions of 8.7, the connect-and-disconnect run on the map, and the restore run |
| All | no console errors, no failed requests, the four measured boxes do not move |

Then the screenshots are opened and looked at, one by one. The check is not passed by its exit
code alone: marks drawn, colours right in both themes, nothing clipped at 390 px.

### Layer 4: in ChatGPT

Nothing in this layer has been run. It is step S19, and its results are written back into 4.13.

1. Build the board, then `scripts/tunnel.sh up` (8.6). It starts the tunnel, starts the server
   with `WRITING_GRAPH_PUBLIC_HOST` set to the tunnel's host, and checks `https://<host>/health`.
2. In ChatGPT: Plugins, plus, "Add custom MCP server", the `/mcp` URL, no authentication, "Create
   as a plugin". Select it with `@`.
3. Paste the cutover notes and say: "Help me write an email to Dana, our VP of Operations, asking
   her to approve moving the Atlas cutover to 28 January." Write down: which tools were called;
   whether a confirmation prompt appeared and for which tool; whether the card rendered; what the
   model said about point 3 and the missing details.
4. "Open editor". Write down: whether full screen is offered; the theme and the style variables
   received; whether `board_load` reached the server (so app-only tools work).
5. Do E2 on the board. Write down whether the model's next turn knows the graph changed.
6. Say "The deadline is Friday 18 December." Expected: a `chat` source, then `fill_gap` with a
   quote. Write down whether the open board refreshed by itself or needed "Refresh".
7. Say "Write it properly, a bit warmer." Expected: `get_writing_graph` with the brief, then
   `submit_draft`. Write down whether any paragraph was rejected and why.
8. Say "Where does the 11 of 38 figure come from?" Expected: `trace_sentence`, and an answer that
   names the notes.
9. Repeat 3 to 5 with the job posting and resume. Watch for the model inventing an answer to R3.
10. Try the three negative prompts of 6.6. None should call a tool.
11. On the email, switch between Board, Map and Document, inline and full screen. For each mode
    write down what fits, what the host clips, and how editing feels; these notes decide D-2.
    Then say "Show me the map." Expected: `open_writing_graph` with `mode="map"`.
12. Say "What changed since the first version?" Expected: `get_writing_graph_history` with
    `compare_from=1`, and an answer that names the paragraphs that changed.
13. Say "Go back to the first version." Expected: `restore_writing_graph`. Write down whether a
    confirmation prompt appeared. Reopen the board: the draft is E1's. Then say "Undo that."
    Expected: a second restore, to the version before.
14. Click "Copy with sources" and paste it into a new message. Then ask "Give me the email with
    its sources." Expected: `get_writing_graph` with `include=["draft_with_sources"]`, and the
    text in the format of 8.5.

## 6.6 Review test cases

For `extensions["com.openai"].review.test_cases` (4.8). The field names are the documented ones.
Wording is final enough to paste; it is checked against what ChatGPT actually does in S19 and
corrected in S21.

Positive:

```json
[
  {
    "description": "Plan a decision email from pasted notes",
    "prompt": "Help me write an email to my VP asking her to approve moving our cutover date. Here are my notes: <notes>",
    "tools_triggered": ["create_writing_graph", "open_writing_graph"],
    "expected_behavior": "Builds a graph with one main point, two to five points, support quoted word for word from the notes, and a specific ask. Anything the notes do not say is left as a named missing detail. Shows the graph card and says in two sentences what is still missing. Invents no facts."
  },
  {
    "description": "Plan a cover letter from a job posting and a resume",
    "prompt": "Help me write a cover letter for this job. Posting: <posting> My resume: <resume>",
    "tools_triggered": ["create_writing_graph", "open_writing_graph"],
    "expected_behavior": "Lists the role's requirements, quoted from the posting. Ties each claim of fit to a line quoted from the resume. A requirement the resume does not support is shown as not answered rather than claimed."
  },
  {
    "description": "Fill a missing detail from the conversation",
    "prompt": "The deadline is Friday 18 December.",
    "tools_triggered": ["add_to_writing_graph", "change_writing_graph", "open_writing_graph"],
    "expected_behavior": "Saves the user's message as a source, fills the missing deadline with a quote from it, and reports that the closing paragraph is now out of date."
  },
  {
    "description": "Rewrite the draft in a requested style without adding facts",
    "prompt": "Make it shorter and a bit warmer, two sentences a paragraph at most.",
    "tools_triggered": ["change_writing_graph", "get_writing_graph", "submit_draft"],
    "expected_behavior": "Changes the style settings, reads the writing brief, and submits new paragraphs that keep every point, use only the listed support, and keep every missing-detail marker. Does not paste the draft into the chat unless asked."
  },
  {
    "description": "Trace a sentence to its support",
    "prompt": "Where does the 11 of 38 figure come from?",
    "tools_triggered": ["trace_sentence"],
    "expected_behavior": "Names the point the sentence belongs to, the piece of support behind it and the exact words in the user's notes."
  }
]
```

Negative:

```json
[
  {
    "description": "A quick rewrite of one sentence needs no graph",
    "prompt": "Make this sentence sound more formal: thanks for getting back to me so fast."
  },
  {
    "description": "Long-form writing is out of scope",
    "prompt": "Write a 2,000 word blog post about the history of container shipping."
  },
  {
    "description": "Reading and summarising is not writing",
    "prompt": "Summarise this email thread for me in three bullet points."
  }
]
```

## 6.7 The two-minute demo

For a recording or a pitch. Rehearsed on the dev page first (layer 3 state), then in ChatGPT once
S19 has passed. Every line is something already asserted above, so nothing in the demo is a
surprise.

| Time | Say | Do | The audience sees |
|---|---|---|---|
| 0:00 | "ChatGPT writes a confident email. You cannot see what it rests on." | Paste the notes, ask for the email. | The card: three points, marks beside each, "1 point has nothing behind it. 2 details are missing." |
| 0:20 | "This is the argument, not the prose. Every piece says what it will become." | "Open editor". | Board left, draft right, thread colours joining them. |
| 0:35 | "Change the argument and only that paragraph is rewritten." | Reword A1, "Update draft". | One paragraph changes. "1 paragraph rewritten, 4 unchanged." |
| 0:55 | "Every sentence has a receipt." | Click the 11 of 38 sentence. | The point, the support, the exact line of the notes. |
| 1:10 | "It will not invent support. It shows the hole." | Point at point 3 and the two pills. Add the quote from Sources, type the deadline, update. | The problem mark clears. One honest pill remains. |
| 1:35 | "Same engine, different document." | Switch to the cover letter. Point at R3 and at the suggestion with no source. Move the mentoring line. | R3 flips to answered. The suggestion was never in the letter. |
| 1:55 | "A graph you edit, a draft you can check." | Stop. | |

## 6.8 Limits to say out loud

These are true of the design, not defects of a build. They are stated in the board's help text
and in the README, and the demo does not hide them.

- **Presence, not entailment.** A quote proves the words are in the source. It does not prove the
  writer's sentence follows from them (C3).
- **Number words are not checked.** "seven years" in point A is the writer's arithmetic from 2019
  to 2026. The number check reads digits only.
- **The plain writer is plain.** Its draft is the writer's own sentences in order. It is correct
  and traceable, and it reads like notes. Better prose needs ChatGPT (`submit_draft`) or the
  server's model writer, and both go through the same validator.
- **Two document types.** The graph model has no notion of sections, headings or citations. It is
  for a message of five paragraphs, not a report.
- **Nothing in layer 4 has been observed.** Until S19 is done, "works in ChatGPT" is a reading of
  the documentation.
