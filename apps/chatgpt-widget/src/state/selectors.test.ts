import type { BoardView, DraftUpdate, GraphSummary } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import { codePointLength } from "../lib/offsets";
import { lengthBar } from "../viz/lengthBar";
import email from "./fixtures/email-board.json";
import answered from "./fixtures/letter-board-answered.json";
import edited from "./fixtures/letter-board-edited.json";
import long from "./fixtures/letter-board-long.json";
import claimed from "./fixtures/letter-board-claimed.json";
import letter from "./fixtures/letter-board.json";
import {
  cardAction,
  connectTargets,
  draftRows,
  lengthLine,
  moveChange,
  plannedWords,
  moveUnderTargets,
  nodeForSentence,
  readerLine,
  sentencesForNode,
  spine,
  threadColour,
  threadOf,
  threadTint,
  sourceSegments,
  trace,
  trayItems,
  updateButton,
  updateNotice,
} from "./selectors";

// The real BoardView of the email fixture, saved once from the server (board_load).
const view = email as unknown as BoardView;
const MAIN = "mp_dca09f0fd5a8";
const ASK = "ask_b6b830741ef2";
const P1 = "pt_5dd60ed619f4";
const P2 = "pt_ed0ce401cb56";
const P3 = "pt_d33fdd1d3346";

type Draft = GraphSummary["draft"];
const draft = (status: Draft["status"], out_of_date = 0): Draft => ({
  status,
  words: 83,
  target: { min: 80, max: 140 },
  out_of_date,
});

describe("the card's second action (5.6)", () => {
  it("is Copy draft when the draft is in step with the graph", () => {
    expect(cardAction(draft("in_sync"))).toBe("copy");
  });

  it("is Update draft while any paragraph is out of date or out of order", () => {
    expect(cardAction(draft("out_of_date", 1))).toBe("update");
    expect(cardAction(draft("in_sync", 2))).toBe("update");
    expect(cardAction(draft("reordered"))).toBe("update");
  });

  it("is Write draft for a graph with no draft at all", () => {
    expect(cardAction(draft("none"))).toBe("write");
  });
});

describe("the reader line", () => {
  it("names the kind of document, then the reader", () => {
    expect(readerLine("email", "Dana Okafor, VP Operations")).toBe(
      "Email to Dana Okafor, VP Operations",
    );
    expect(readerLine("cover_letter", "the hiring manager at a logistics firm")).toBe(
      "Cover letter to the hiring manager at a logistics firm",
    );
  });
});

describe("thread colours", () => {
  it("takes the five thread colours in turn by thread number", () => {
    expect(threadColour(1)).toBe("var(--wg-thread-1)");
    expect(threadColour(5)).toBe("var(--wg-thread-5)");
    expect(threadColour(6)).toBe("var(--wg-thread-1)");
  });

  it("has no colour for a point that is not in the draft", () => {
    expect(threadColour(null)).toBe("transparent");
  });
});

describe("threadOf", () => {
  it("is the number of a point, and of everything that backs it", () => {
    expect(threadOf(view, P1)).toBe(1);
    expect(threadOf(view, "ev_bdb0a361d7d5")).toBe(1);
    expect(threadOf(view, P2)).toBe(2);
    expect(threadOf(view, "ev_77a2652e56eb")).toBe(2);
    expect(threadOf(view, "gap_80a79cfa0e26")).toBe(2);
    expect(threadOf(view, P3)).toBe(3);
  });

  it("is none for the main point, the ask, a gap on the ask, and an unknown id", () => {
    expect(threadOf(view, MAIN)).toBeNull();
    expect(threadOf(view, ASK)).toBeNull();
    expect(threadOf(view, "gap_d5a7f36422cd")).toBeNull();
    expect(threadOf(view, "nope")).toBeNull();
  });
});

describe("sentences and the nodes behind them", () => {
  it("a point's own sentence is the one that leads its paragraph", () => {
    expect(sentencesForNode(view, P1).map((s) => s.id)).toEqual(["p_pt_5dd60ed619f4.s1"]);
  });

  it("a piece of evidence has the sentence that carries it", () => {
    expect(sentencesForNode(view, "ev_bdb0a361d7d5").map((s) => s.id)).toEqual([
      "p_pt_5dd60ed619f4.s2",
    ]);
  });

  it("has none for a gap, which is only a placeholder, or an unknown id", () => {
    expect(sentencesForNode(view, "gap_80a79cfa0e26")).toEqual([]);
    expect(sentencesForNode(view, "nope")).toEqual([]);
  });

  it("finds a sentence that only links the evidence, in draft order", () => {
    const linked = structuredClone(view);
    linked.draft!.paragraphs[2].sentences[0].links.push({
      evidence_id: "ev_db5d3487a371",
      phrase: "not ready",
      char_start: 0,
      char_end: 9,
    });
    expect(sentencesForNode(linked, "ev_db5d3487a371").map((s) => s.id)).toEqual([
      "p_pt_5dd60ed619f4.s1",
      "p_pt_5dd60ed619f4.s3",
    ]);
  });

  it("names the node a sentence was written from, and none for a greeting", () => {
    expect(nodeForSentence(view, "p_pt_5dd60ed619f4.s3")).toBe("ev_db5d3487a371");
    expect(nodeForSentence(view, "p_mp_dca09f0fd5a8.s1")).toBe(MAIN);
    expect(nodeForSentence(view, "p_greeting.s1")).toBeNull();
    expect(nodeForSentence(view, "nope")).toBeNull();
  });

  it("has no sentences when there is no draft", () => {
    const bare = { ...view, draft: null } as BoardView;
    expect(sentencesForNode(bare, P1)).toEqual([]);
    expect(nodeForSentence(bare, "p_pt_5dd60ed619f4.s1")).toBeNull();
  });
});

describe("length line of the gutter", () => {
  it("says a range of sentences, or the one number when there is one", () => {
    expect(lengthLine({ min: 1, max: 4 })).toBe("1 to 4 sentences");
    expect(lengthLine({ min: 1, max: 1 })).toBe("1 sentence");
    expect(lengthLine({ min: 2, max: 2 })).toBe("2 sentences");
  });
});

describe("the spine (5.6)", () => {
  const board = spine(view, []);

  it("is the main point, the top-level points in order, and the ask", () => {
    expect(board.main.id).toBe(MAIN);
    expect(board.points.map((p) => p.id)).toEqual([P1, P2, P3]);
    expect(board.ask.id).toBe(ASK);
  });

  it("carries the words, the thread, and what each becomes", () => {
    expect(board.main).toMatchObject({
      text: "We should move the Atlas cutover from 14 January to 28 January.",
      thread: null,
      becomes: "Opening paragraph",
      length: "1 to 4 sentences",
    });
    expect(board.points.map((p) => [p.thread, p.becomes])).toEqual([
      [1, "Paragraph 2 of 5"],
      [2, "Paragraph 3 of 5"],
      [3, "Paragraph 4 of 5"],
    ]);
    expect(board.ask).toMatchObject({ becomes: "Closing paragraph", thread: null });
  });

  it("carries the support count and status of each point", () => {
    expect(board.points.map((p) => p.status)).toEqual(["backed", "backed", "bare"]);
    expect(board.points[1].support).toEqual({ have: 1, open: 1, want_min: 1, want_max: 3 });
    expect(board.main.support).toBeNull();
  });

  it("puts the evidence of a point in chips that say where it came from", () => {
    const chips = board.points[0].children;
    expect(chips.map((c) => c.id)).toEqual(["ev_bdb0a361d7d5", "ev_db5d3487a371"]);
    expect(chips[0]).toMatchObject({
      kind: "evidence",
      basis: "quoted",
      from: "From Cutover notes",
      text: "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation.",
    });
  });

  it("puts a gap in a socket after the evidence, with its label and question", () => {
    expect(board.points[1].children.map((c) => c.kind)).toEqual(["evidence", "gap"]);
    expect(board.points[1].children[1]).toMatchObject({
      id: "gap_80a79cfa0e26",
      label: "cost of delay",
      question: "What would two more weeks cost?",
    });
    expect(board.ask.children).toEqual([
      { kind: "gap", id: "gap_d5a7f36422cd", label: "deadline", question: "By when do you need an answer?" },
    ]);
    expect(board.points[2].children).toEqual([]);
  });

  it("marks nothing as changed while the draft is in step", () => {
    expect(board.points.some((p) => p.stale)).toBe(false);
  });

  it("marks a row whose paragraph is stale, and only that one", () => {
    const stale = structuredClone(view);
    stale.draft_status.paragraphs["p_pt_5dd60ed619f4"] = "stale";
    const rows = spine(stale, []);
    expect(rows.points.map((p) => p.stale)).toEqual([true, false, false]);
  });

  it("shows the words the writer typed and has not yet saved", () => {
    const rows = spine(view, [{ id: P3, text: "Customers will hardly notice." }]);
    expect(rows.points[2]).toMatchObject({ text: "Customers will hardly notice.", unsent: true });
    expect(rows.points[0]).toMatchObject({ unsent: false });
    expect(view.graph.nodes.find((n) => n.id === P3)!.text).toBe("Customers will not notice the delay.");
  });

  it("calls model-suggested evidence a suggestion, to confirm or remove", () => {
    const suggested = structuredClone(view);
    const node = suggested.graph.nodes.find((n) => n.id === "ev_77a2652e56eb")!;
    node.basis = "unconfirmed";
    node.quote = null;
    const chip = spine(suggested, []).points[1].children[0];
    expect(chip).toMatchObject({
      kind: "suggestion",
      basis: "unconfirmed",
      from: "Suggested by ChatGPT",
    });
  });

  it("says 'You said this' for what the writer stated, and says when it is not written out", () => {
    const stated = structuredClone(view);
    const node = stated.graph.nodes.find((n) => n.id === "ev_77a2652e56eb")!;
    node.basis = "stated";
    node.quote = null;
    node.doc_role = "backing";
    expect(spine(stated, []).points[1].children[0]).toMatchObject({
      kind: "evidence",
      basis: "stated",
      from: "You said this",
      note: "Not written out",
    });
  });

  it("says backing is cited when a sentence of the draft links it, not that it is missing", () => {
    const cited = structuredClone(view);
    cited.graph.nodes.find((n) => n.id === "ev_77a2652e56eb")!.doc_role = "backing";
    const paragraph = cited.draft!.paragraphs.find((p) => p.id === "p_pt_ed0ce401cb56")!;
    paragraph.sentences = paragraph.sentences.filter((s) => s.node_id !== "ev_77a2652e56eb");
    paragraph.sentences[0].links = [{ evidence_id: "ev_77a2652e56eb", phrase: "11 of 38" } as never];
    expect(spine(cited, []).points[1].children[0]).toMatchObject({
      id: "ev_77a2652e56eb",
      note: "Cited in the draft",
    });
  });

  it("lists a point that sits under a point beneath it", () => {
    const nested = structuredClone(view);
    nested.graph.nodes.push({
      ...nested.graph.nodes.find((n) => n.id === P3)!,
      id: "pt_sub",
      text: "Support has no new tickets to cover.",
      thread: null,
    });
    nested.graph.edges.push({
      id: "e_sub",
      source: "pt_sub",
      target: P3,
      relation: "supports",
      producer: "model",
    });
    const sub = spine(nested, []).points[2].children;
    expect(sub).toHaveLength(1);
    expect(sub[0]).toMatchObject({ kind: "point" });
  });
});

describe("moving a row with the menu", () => {
  const ids = ["a", "b", "c"];

  it("up from the second place goes first; from later it goes after the one before that", () => {
    expect(moveChange(ids, "b", "up")).toEqual({ op: "move", id: "b", first: true });
    expect(moveChange(ids, "c", "up")).toEqual({ op: "move", id: "c", after: "a" });
  });

  it("down goes after the next one", () => {
    expect(moveChange(ids, "a", "down")).toEqual({ op: "move", id: "a", after: "b" });
    expect(moveChange(ids, "b", "down")).toEqual({ op: "move", id: "b", after: "c" });
  });

  it("has nowhere to go from the ends", () => {
    expect(moveChange(ids, "a", "up")).toBeNull();
    expect(moveChange(ids, "c", "down")).toBeNull();
    expect(moveChange(ids, "nope", "up")).toBeNull();
  });
});

// The trace (5.3, 5.7) is read from the board alone: no tool is called to draw it.
const A1 = "ev_bdb0a361d7d5";
const A2 = "ev_db5d3487a371";
const GAP_DEADLINE = "gap_d5a7f36422cd";
const S_A1 = "p_pt_5dd60ed619f4.s2";
const S_P1 = "p_pt_5dd60ed619f4.s1";
const S_P3 = "p_pt_d33fdd1d3346.s1";
const S_ASK = "p_ask_b6b830741ef2.s1";

describe("tracing a sentence of the draft", () => {
  it("takes a sentence written from evidence to the point it backs, then to the quote and its source", () => {
    const t = trace(view, S_A1);
    expect(t).not.toBeNull();
    expect(t?.sentence).toBe(
      "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation.",
    );
    expect(t?.paragraph).toBe("Paragraph 2 of 5");
    expect(t?.node).toMatchObject({ id: P1, kind: "point", thread: 1, becomes: "Paragraph 2 of 5" });
    expect(t?.node?.text).toBe("The billing data is not ready for a 14 January cutover.");
    expect(t?.evidence.map((e) => e.id)).toEqual([A1]);
    const [a1] = t?.evidence ?? [];
    expect(a1.phrase).toBe(
      "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation",
    );
    expect(a1.basis).toBe("quoted");
    expect(a1.quote).toMatchObject({
      sourceLabel: "Cutover notes",
      locator: "chars:73-125",
      exact: "11 of 38 merchant accounts still fail reconciliation",
    });
    expect(a1.quote?.before.endsWith("on 4 December: ")).toBe(true);
    expect(a1.quote?.after.startsWith(".\n- Vendor says the ledger fix ships")).toBe(true);
    expect(t?.gaps).toEqual([]);
    expect(t?.note).toBeNull();
  });

  it("gives the context as the source holds it, up to 80 characters on each side", () => {
    const quote = trace(view, S_A1)?.evidence[0].quote;
    const source = view.graph.sources[0].text;
    expect(quote?.before).toBe(source.slice(Math.max(0, 73 - 80), 73));
    expect(quote?.after).toBe(source.slice(125, 125 + 80));
  });

  it("shows every piece of support behind a point's own sentence", () => {
    const t = trace(view, S_P1);
    expect(t?.node?.id).toBe(P1);
    expect(t?.evidence.map((e) => e.id)).toEqual([A1, A2]);
    expect(t?.evidence.every((e) => e.phrase === null)).toBe(true);
  });

  it("lists the details still missing from a sentence", () => {
    const t = trace(view, S_ASK);
    expect(t?.node).toMatchObject({ id: ASK, kind: "ask", becomes: "Closing paragraph" });
    expect(t?.gaps).toEqual(["By when do you need an answer?"]);
    expect(t?.gapIds).toEqual([GAP_DEADLINE]);
  });

  it("says plainly when nothing backs a point", () => {
    const t = trace(view, S_P3);
    expect(t?.node?.id).toBe(P3);
    expect(t?.evidence).toEqual([]);
    expect(t?.note).toBe("Nothing backs this yet.");
  });

  it("names a line that comes from the style sheet, with nothing behind it", () => {
    const t = trace(view, "p_greeting.s1");
    expect(t?.node).toBeNull();
    expect(t?.paragraph).toBe("Greeting");
    expect(t?.note).toBe("Fixed line from Style.");
    expect(trace(view, "p_signoff.s1")?.paragraph).toBe("Sign-off");
  });

  it("says when the link to the graph was lost by editing the text elsewhere", () => {
    const lost = structuredClone(view);
    for (const p of lost.draft?.paragraphs ?? []) {
      for (const s of p.sentences) if (s.id === S_A1) s.link_lost = true;
    }
    expect(trace(lost, S_A1)?.note).toBe(
      "Edited outside the graph. Update the draft to restore the link.",
    );
  });

  it("says when what a sentence was written from has been removed", () => {
    const gone = structuredClone(view);
    gone.graph.nodes = gone.graph.nodes.filter((n) => n.id !== P3);
    const t = trace(gone, S_P3);
    expect(t?.node).toBeNull();
    expect(t?.note).toBe("What this sentence was written from is no longer in the graph.");
  });

  it("has nothing for a sentence that is not in the draft, or when there is no draft", () => {
    expect(trace(view, "p_nope.s1")).toBeNull();
    expect(trace({ ...view, draft: null }, S_A1)).toBeNull();
  });

  it("leaves the stated evidence without a quote and says the writer said it", () => {
    const stated = structuredClone(view);
    const node = stated.graph.nodes.find((n) => n.id === A1)!;
    node.basis = "stated";
    node.quote = null;
    const [a1] = trace(stated, S_A1)?.evidence ?? [];
    expect(a1.quote).toBeNull();
    expect(a1.note).toBe("You said this");
  });
});

describe("the draft as rows", () => {
  const rows = draftRows(view, []);

  it("lists the greeting, the five paragraphs and the sign-off in the draft's order", () => {
    expect(rows.map((r) => r.id)).toEqual([
      "p_greeting",
      "p_mp_dca09f0fd5a8",
      "p_pt_5dd60ed619f4",
      "p_pt_ed0ce401cb56",
      "p_pt_d33fdd1d3346",
      "p_ask_b6b830741ef2",
      "p_signoff",
    ]);
  });

  it("numbers the body paragraphs and leaves the fixed lines without a number", () => {
    expect(rows.map((r) => r.number)).toEqual([null, 1, 2, 3, 4, 5, null]);
    expect(rows[2]).toMatchObject({ kind: "paragraph", label: "Paragraph 2 of 5", thread: 1 });
    expect(rows[0]).toMatchObject({ fixed: true, thread: null });
  });

  it("splits a sentence at the words that rest on evidence", () => {
    const row = rows[2];
    if (row.kind !== "paragraph") throw new Error("expected a paragraph");
    const a1 = row.sentences.find((s) => s.id === S_A1)!;
    expect(a1.state).toBe("backed");
    expect(a1.parts).toEqual([
      {
        kind: "link",
        evidenceId: A1,
        text: "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation",
      },
      { kind: "text", text: "." },
    ]);
  });

  it("draws the words of every sentence and the spaces between, so the text reads as written", () => {
    for (const row of rows) {
      if (row.kind !== "paragraph") continue;
      const text = view.draft!.text.slice(
        view.draft!.paragraphs.find((p) => p.id === row.id)!.char_start,
        view.draft!.paragraphs.find((p) => p.id === row.id)!.char_end,
      );
      const drawn = row.pieces
        .map((piece) =>
          piece.kind === "space"
            ? piece.text
            : piece.sentence.parts.map((part) => part.text).join(""),
        )
        .join("");
      expect(drawn).toBe(text);
    }
  });

  it("turns [missing: ...] into a pill that names the gap", () => {
    const row = rows[3];
    if (row.kind !== "paragraph") throw new Error("expected a paragraph");
    const first = row.sentences[0];
    expect(first.parts.filter((p) => p.kind === "pill")).toEqual([
      { kind: "pill", gapId: "gap_80a79cfa0e26", label: "cost of delay", text: "[missing: cost of delay]" },
    ]);
    const ask = rows[5];
    if (ask.kind !== "paragraph") throw new Error("expected a paragraph");
    expect(ask.sentences[0].parts.some((p) => p.kind === "pill" && p.label === "deadline")).toBe(true);
  });

  it("marks a sentence nothing backs, and one with only its own claim", () => {
    const states = Object.fromEntries(
      rows.flatMap((r) => (r.kind === "paragraph" ? r.sentences.map((s) => [s.id, s.state]) : [])),
    );
    expect(states[S_P3]).toBe("bare");
    expect(states[S_P1]).toBe("plain");
    expect(states["p_greeting.s1"]).toBe("fixed");
    expect(states[S_A1]).toBe("backed");
  });

  it("calls a paragraph out of date when its point has changed since it was written", () => {
    const stale = structuredClone(view);
    stale.draft_status.paragraphs["p_pt_5dd60ed619f4"] = "stale";
    const marked = draftRows(stale, []).map((r) => [r.id, r.state]);
    expect(marked.filter(([, state]) => state === "out_of_date")).toEqual([["p_pt_5dd60ed619f4", "out_of_date"]]);
  });

  it("marks the paragraphs just rewritten, and only those", () => {
    const changed = draftRows(view, ["p_pt_5dd60ed619f4"]);
    expect(changed.filter((r) => r.changed).map((r) => r.id)).toEqual(["p_pt_5dd60ed619f4"]);
  });

  it("keeps a paragraph that was edited by hand marked as such", () => {
    const edited = structuredClone(view);
    edited.draft_status.manual = ["p_pt_d33fdd1d3346"];
    const row = draftRows(edited, []).find((r) => r.id === "p_pt_d33fdd1d3346");
    expect(row?.manual).toBe(true);
  });

  it("holds the place of a paragraph that is in the outline and not yet in the draft", () => {
    const fresh = structuredClone(view);
    fresh.draft!.paragraphs = fresh.draft!.paragraphs.filter((p) => p.id !== "p_pt_ed0ce401cb56");
    fresh.draft_status.paragraphs["p_pt_ed0ce401cb56"] = "new";
    const list = draftRows(fresh, []);
    expect(list.map((r) => r.id)).toEqual([
      "p_greeting",
      "p_mp_dca09f0fd5a8",
      "p_pt_5dd60ed619f4",
      "p_pt_ed0ce401cb56",
      "p_pt_d33fdd1d3346",
      "p_ask_b6b830741ef2",
      "p_signoff",
    ]);
    expect(list[3]).toMatchObject({ kind: "new", state: "out_of_date", thread: 2, label: "Paragraph 3 of 5" });
    expect(list[3].kind === "new" && list[3].text).toBe(
      "Cutting over on the original date would cost more than waiting.",
    );
  });

  it("is empty when there is no draft", () => {
    expect(draftRows({ ...view, draft: null }, [])).toEqual([]);
  });
});

describe("the update button (5.7)", () => {
  it("says Write draft when there is no draft", () => {
    expect(updateButton(draft("none"), false)).toEqual({ label: "Write draft", count: null, disabled: false });
  });

  it("says Update draft with the number of paragraphs that are out of date", () => {
    expect(updateButton(draft("out_of_date", 2), false)).toEqual({
      label: "Update draft",
      count: 2,
      disabled: false,
    });
  });

  it("offers an update that costs nothing when only the order changed", () => {
    expect(updateButton(draft("reordered"), false)).toEqual({ label: "Update draft", count: null, disabled: false });
  });

  it("is disabled and says so when the draft is in step", () => {
    expect(updateButton(draft("in_sync"), false)).toEqual({ label: "Up to date", count: null, disabled: true });
  });

  it("says Writing… and cannot be pressed again while the server works", () => {
    expect(updateButton(draft("out_of_date", 1), true)).toEqual({ label: "Writing…", count: null, disabled: true });
  });
});

describe("what the toast says after an update (5.8)", () => {
  const update = (changed: string[], kept: string[], rejected: DraftUpdate["rejected"] = []): DraftUpdate => ({
    revision_id: "rev_2",
    changed,
    kept,
    removed: [],
    rejected,
    words: 83,
    findings: [],
  });

  it("counts the paragraphs rewritten and those kept, not the greeting and sign-off", () => {
    const text = updateNotice(
      update(
        ["p_pt_5dd60ed619f4"],
        ["p_greeting", "p_mp_dca09f0fd5a8", "p_pt_ed0ce401cb56", "p_pt_d33fdd1d3346", "p_ask_b6b830741ef2", "p_signoff"],
      ),
      view,
    );
    expect(text).toBe("Draft updated. 1 paragraph rewritten, 4 unchanged.");
  });

  it("uses the plural, and says so when nothing needed rewriting", () => {
    expect(updateNotice(update(["a", "b"], ["c"]), view)).toBe("Draft updated. 2 paragraphs rewritten, 1 unchanged.");
    expect(updateNotice(update([], ["a", "b", "c"]), view)).toBe("Draft updated. Nothing needed rewriting.");
  });

  it("says that the writer's own wording is shown when the host's version was refused", () => {
    const refused = update(
      ["p_pt_5dd60ed619f4"],
      ["p_pt_d33fdd1d3346"],
      [{ id: "p_pt_ed0ce401cb56", errors: [{ code: "number_not_backed", paragraph_id: "p_pt_ed0ce401cb56", message: "12" }] }],
    );
    expect(updateNotice(refused, view)).toBe(
      "Draft updated. 1 paragraph rewritten, 1 unchanged. ChatGPT's version of paragraph 3 added a number that is not in your graph, so your own wording is shown.",
    );
  });

  it("uses plain words for any other reason a version was refused", () => {
    const refused = update([], [], [
      { id: "p_pt_d33fdd1d3346", errors: [{ code: "placeholder_missing", paragraph_id: "p_pt_d33fdd1d3346", message: "x" }] },
    ]);
    expect(updateNotice(refused, view)).toContain(
      "ChatGPT's version of paragraph 4 could not be used, so your own wording is shown.",
    );
  });
});

describe("the gap behind a pill", () => {
  it("is the node the sentence's placeholder names", () => {
    expect(view.graph.nodes.find((n) => n.id === GAP_DEADLINE)?.label).toBe("deadline");
  });
});

describe("the tint behind a thread", () => {
  it("is the thread's own, taken in turn like its colour; a line with no thread has the plain surface", () => {
    expect(threadTint(1)).toBe("var(--wg-tint-1)");
    expect(threadTint(6)).toBe("var(--wg-tint-1)");
    expect(threadTint(null)).toBe("var(--wg-surface-2)");
  });
});

describe("a source with the quoted words marked (5.6)", () => {
  const source = view.graph.sources[0];
  const quoted = view.graph.nodes.filter((n) => n.quote?.source_id === source.id);

  it("spells out the source exactly, so nothing is lost or added", () => {
    const segments = sourceSegments(view, source.id, []);
    expect(segments.map((s) => s.text).join("")).toBe(source.text);
  });

  it("marks each quoted span, and only the spans asked for as active", () => {
    const a1 = "ev_bdb0a361d7d5";
    const segments = sourceSegments(view, source.id, [a1]);
    const marked = segments.filter((s) => s.evidenceId !== null);
    expect(marked.length).toBe(quoted.length);
    const active = marked.filter((s) => s.active);
    expect(active.map((s) => [s.evidenceId, s.text])).toEqual([[a1, "11 of 38 merchant accounts still fail reconciliation"]]);
    expect(segments.filter((s) => s.evidenceId === null).every((s) => !s.active)).toBe(true);
  });

  it("is one plain segment for a source nothing quotes, and empty for an unknown source", () => {
    expect(sourceSegments(view, "src_missing", [])).toEqual([]);
    const extra = { ...source, id: "src_plain", label: "Plain", text: "Nothing here is quoted." };
    const withExtra = { ...view, graph: { ...view.graph, sources: [...view.graph.sources, extra] } } as BoardView;
    expect(sourceSegments(withExtra, "src_plain", [])).toEqual([
      { text: "Nothing here is quoted.", evidenceId: null, active: false, start: 0 },
    ]);
  });

  it("gives each segment the code point its text starts at, so a selection can be placed in the source", () => {
    const segments = sourceSegments(view, source.id, []);
    let at = 0;
    for (const segment of segments) {
      expect(segment.start).toBe(at);
      at += codePointLength(segment.text);
    }
    expect(at).toBe(codePointLength(source.text));
  });

  it("counts code points, not UTF-16 units, so an emoji before a quote does not move it", () => {
    const text = "Call 😀 Maya. The deadline is Friday. Thanks.";
    const exact = "The deadline is Friday.";
    const start = 13; // "Call 😀 Maya. " is 14 UTF-16 units but 13 code points
    const base = view.graph.nodes.find((n) => n.quote?.source_id === source.id)!;
    const node = {
      ...base,
      id: "ev_emoji",
      quote: { ...base.quote!, source_id: "src_emoji", exact, char_start: start, char_end: start + codePointLength(exact) },
    };
    const extra = { ...source, id: "src_emoji", label: "Emoji", text };
    const board = {
      ...view,
      graph: { ...view.graph, sources: [...view.graph.sources, extra], nodes: [...view.graph.nodes, node] },
    } as BoardView;
    const segments = sourceSegments(board, "src_emoji", []);
    expect(segments.map((s) => s.text)).toEqual(["Call 😀 Maya. ", exact, " Thanks."]);
    expect(segments.map((s) => s.start)).toEqual([0, start, start + codePointLength(exact)]);
  });
});

// The cover letter (6.4), saved from the server at C1, after C2's first step, and after C2.
const letterView = letter as unknown as BoardView;
const claimedView = claimed as unknown as BoardView;
const answeredView = answered as unknown as BoardView;

/** The id of the node whose words begin with this text; the saved ids are random. */
function idOf(board: BoardView, text: string): string {
  const found = board.graph.nodes.find((n) => n.text.startsWith(text));
  if (!found) throw new Error(`No node begins with "${text}".`);
  return found.id;
}
const R1_TEXT = "5+ years building production data pipelines.";
const R2_TEXT = "Hands-on experience with Spark and Airflow.";
const R3_TEXT = "Experience leading a small team or mentoring engineers.";

describe("the requirements lane (5.5)", () => {
  it("is not there when the graph has no requirements, and no row holds one", () => {
    const board = spine(view, []);
    expect(board.lane).toBeNull();
    for (const row of [board.main, ...board.points, board.ask]) expect(row.requirements).toEqual([]);
  });

  it("is headed by the label the server sends, and is there once the graph has requirements", () => {
    expect(spine(letterView, []).lane?.label).toBe("Role requirements");
    expect(spine(answeredView, []).lane?.label).toBe("Role requirements");
  });

  it("puts a requirement in the row of the point that answers it, with the words the server gives it", () => {
    const board = spine(letterView, []);
    const [a, b] = board.points;
    expect(a.requirements).toEqual([
      {
        id: idOf(letterView, R1_TEXT),
        text: R1_TEXT,
        status: "answered",
        becomes: "Answered in paragraph 2",
        answeredBy: [a.id],
      },
    ]);
    expect(b.requirements.map((r) => [r.text, r.becomes])).toEqual([[R2_TEXT, "Answered in paragraph 3"]]);
    expect(board.main.requirements).toEqual([]);
  });

  it("gives a requirement no point answers a row of its own, and says nobody has", () => {
    const board = spine(letterView, []);
    expect(board.lane?.unanswered).toEqual([
      {
        id: idOf(letterView, R3_TEXT),
        text: R3_TEXT,
        status: "unanswered",
        becomes: "Not answered yet",
        answeredBy: [],
      },
    ]);
  });

  it("moves the requirement into the row of the point that answers it once one does", () => {
    const board = spine(answeredView, []);
    expect(board.lane?.unanswered).toEqual([]);
    const c = board.points.find((p) => p.text.startsWith("I already mentor"));
    expect(c?.requirements).toEqual([
      {
        id: idOf(answeredView, R3_TEXT),
        text: R3_TEXT,
        status: "answered",
        becomes: "Answered in paragraph 4",
        answeredBy: [c?.id],
      },
    ]);
  });

  it("calls a requirement claimed while the point that answers it has nothing behind it", () => {
    const board = spine(claimedView, []);
    expect(board.lane?.unanswered).toEqual([]);
    const c = board.points.find((p) => p.text.startsWith("I already mentor"));
    expect(c?.status).toBe("bare");
    expect(c?.requirements.map((r) => [r.text, r.status, r.becomes])).toEqual([
      [R3_TEXT, "claimed", "Its point has no support yet"],
    ]);
  });

  it("shows a requirement in the row of every point that answers it, in the posting's order", () => {
    const both = structuredClone(letterView);
    const [a, b] = spine(both, []).points;
    both.graph.edges.push({
      id: "e_twice",
      source: b.id,
      target: idOf(both, R1_TEXT),
      relation: "addresses",
      producer: "model",
    });
    const board = spine(both, []);
    expect(board.points[0].requirements.map((r) => r.text)).toEqual([R1_TEXT]);
    expect(board.points[1].requirements.map((r) => r.text)).toEqual([R1_TEXT, R2_TEXT]);
    expect(board.points[1].requirements[0].answeredBy).toEqual([a.id, b.id]);
  });
});

describe("moving a piece of support under another point", () => {
  it("offers every point but the one it hangs from, each with its place and words", () => {
    const board = spine(claimedView, []);
    const b = board.points.find((p) => p.text.startsWith("I have used Spark"))!;
    const mentoring = b.children.find((c) => c.kind === "evidence" && c.text.startsWith("I mentored"))!;
    const targets = moveUnderTargets(board, mentoring.id);
    expect(targets.map((t) => t.label)).toEqual([
      "Point 1: I have spent seven years building production da…",
      "Point 3: I already mentor the engineers around me.",
    ]);
    expect(targets.map((t) => t.id)).toEqual([board.points[0].id, board.points[2].id]);
  });

  it("shortens long words so a menu item stays one line", () => {
    const board = spine(claimedView, []);
    const long = structuredClone(claimedView);
    long.graph.nodes.find((n) => n.id === board.points[0].id)!.text = "x".repeat(200);
    const mentoring = board.points[1].children.find((c) => c.kind === "evidence")!;
    const [first] = moveUnderTargets(spine(long, []), mentoring.id);
    expect(first.label.length).toBeLessThanOrEqual("Point 1: ".length + 48);
    expect(first.label.endsWith("…")).toBe(true);
  });

  it("is empty for something that is not a piece of support, and for an unknown id", () => {
    const board = spine(claimedView, []);
    expect(moveUnderTargets(board, board.points[0].id)).toEqual([]);
    expect(moveUnderTargets(board, "ev_missing")).toEqual([]);
  });
});

describe("what a trace says the sentence answers", () => {
  it("names each requirement of the point, with the words it quotes from the posting", () => {
    const c = idOf(answeredView, "I already mentor");
    const [sentence] = sentencesForNode(answeredView, c);
    const t = trace(answeredView, sentence.id);
    const posting = answeredView.graph.sources.find((s) => s.text.includes(R3_TEXT.slice(0, -1)))!;
    expect(t?.requirements).toEqual([
      {
        id: idOf(answeredView, R3_TEXT),
        text: R3_TEXT,
        quote: expect.objectContaining({
          sourceLabel: posting.label,
          locator: "chars:292-346",
          exact: "Experience leading a small team or mentoring engineers",
        }),
      },
    ]);
  });

  it("has none for an email, whose graph has no requirements", () => {
    expect(trace(view, S_A1)?.requirements).toEqual([]);
  });
});

// C3 (06, 6.4): B1 is reworded at version 5, then the draft is updated.
const editedView = edited as unknown as BoardView;
const longView = long as unknown as BoardView;

describe("the length bar's planned count (5.9)", () => {
  it("is the outline's count while the draft is out of date", () => {
    expect(editedView.summary.draft.words).toBe(106);
    expect(plannedWords(editedView)).toBe(116);
  });

  it("reads '106 words, 116 after update', as C3 says", () => {
    const bar = lengthBar({
      words: editedView.summary.draft.words,
      planned: plannedWords(editedView),
      target: editedView.summary.draft.target,
    });
    expect(bar.left).toBe("106 words, 116 after update");
    expect(bar.tick).not.toBeNull();
  });

  it("is none once the draft is in step with the graph, so the bar has no tick", () => {
    expect(plannedWords(longView)).toBeNull();
    expect(plannedWords(letterView)).toBeNull();
    expect(plannedWords(view)).toBeNull();
  });

  it("is none when there is no draft", () => {
    expect(plannedWords({ ...view, draft: null, draft_status: { ...view.draft_status, overall: "none" } } as BoardView)).toBeNull();
  });
});

describe("Show changes (5.8)", () => {
  const rows = draftRows(longView, []);
  const rewritten = Object.keys(longView.draft!.previous);

  it("has a diff for the one paragraph the update rewrote, and none for the others", () => {
    expect(rewritten).toHaveLength(1);
    const withDiff = rows.filter((row) => row.kind === "paragraph" && row.diff !== null);
    expect(withDiff.map((row) => row.id)).toEqual(rewritten);
  });

  it("marks the old ending as removed and the longer one as added", () => {
    const row = rows.find((r) => r.id === rewritten[0])!;
    if (row.kind !== "paragraph" || row.diff === null) throw new Error("no diff");
    const removed = row.diff.filter((run) => run.kind === "removed").map((run) => run.text);
    const added = row.diff.filter((run) => run.kind === "added").map((run) => run.text);
    expect(removed).toEqual(["minutes. "]);
    expect(added).toEqual(["minutes, so the routing team had results before the morning shift. "]);
  });

  it("has none before any update has replaced a paragraph", () => {
    expect(Object.keys(letterView.draft!.previous)).toEqual([]);
    expect(draftRows(letterView, []).every((row) => row.kind !== "paragraph" || row.diff === null)).toBe(true);
  });
});

describe("words not in your graph (3.4)", () => {
  /** A sentence of C3 with its first plain words marked as added, the way the OpenAI writer's would be. */
  function withAdded(): { board: BoardView; sentenceId: string; word: string } {
    const sentences = draftRows(longView, []).flatMap((row) => (row.kind === "paragraph" ? row.sentences : []));
    for (const sentence of sentences) {
      let at = 0;
      for (const part of sentence.parts) {
        if (part.kind === "text" && part.text.trim().length >= 4) {
          const lead = part.text.length - part.text.trimStart().length;
          const board = structuredClone(longView);
          const wire = board.draft!.paragraphs.flatMap((p) => p.sentences).find((s) => s.id === sentence.id)!;
          wire.added = [[at + lead, at + lead + 3]];
          return { board, sentenceId: sentence.id, word: part.text.slice(lead, lead + 3) };
        }
        at += part.text.length;
      }
    }
    throw new Error("no plain words in the fixture");
  }

  it("are parts of their own, and the sentence still reads whole", () => {
    const { board, sentenceId, word } = withAdded();
    const sentence = draftRows(board, [])
      .flatMap((row) => (row.kind === "paragraph" ? row.sentences : []))
      .find((s) => s.id === sentenceId)!;
    expect(sentence.parts.filter((part) => part.kind === "added").map((part) => part.text)).toEqual([word]);
    expect(sentence.parts.map((part) => part.text).join("")).toBe(sentence.text);
  });

  it("are none for the plain writer", () => {
    const parts = draftRows(longView, []).flatMap((row) =>
      row.kind === "paragraph" ? row.sentences.flatMap((s) => s.parts) : [],
    );
    expect(parts.some((part) => part.kind === "added")).toBe(false);
  });
});

// What is not connected (2.4: not placed, so not written) and where it could go (5.7).
describe("trayItems and connectTargets", () => {
  const P1 = "pt_5dd60ed619f4";
  const P2 = "pt_ed0ce401cb56";
  const P3 = "pt_d33fdd1d3346";
  const EV1 = "ev_bdb0a361d7d5";
  const EV2 = "ev_db5d3487a371";
  const GAP = "gap_80a79cfa0e26";
  const MAIN = "mp_dca09f0fd5a8";

  /** The board as the server would send it with some edges gone and those nodes unplaced. */
  function without(edgesGone: (e: BoardView["graph"]["edges"][number]) => boolean, unplaced: string[]): BoardView {
    const base = email as unknown as BoardView;
    return {
      ...base,
      graph: { ...base.graph, edges: base.graph.edges.filter((e) => !edgesGone(e)) },
      outline: { ...base.outline, unplaced },
    } as BoardView;
  }

  it("is empty when everything is placed", () => {
    expect(trayItems(view)).toEqual([]);
  });

  it("lists a detached point once, with how much hangs from it, not its support separately", () => {
    const detached = without((e) => e.source === P1 && e.relation === "supports", [P1, EV1, EV2]);
    expect(trayItems(detached)).toEqual([
      {
        id: P1,
        kind: "point",
        text: "The billing data is not ready for a 14 January cutover.",
        label: null,
        under: 2,
      },
    ]);
  });

  it("lists support that lost its point one by one", () => {
    const loose = without((e) => e.target === P1 && e.relation === "supports", [EV1, EV2]);
    expect(trayItems(loose).map((i) => [i.id, i.kind, i.under])).toEqual([
      [EV1, "evidence", 0],
      [EV2, "evidence", 0],
    ]);
  });

  it("lists a missing detail with its label and question", () => {
    const loose = without((e) => e.target === GAP, [GAP]);
    expect(trayItems(loose)).toEqual([
      { id: GAP, kind: "gap", text: "What would two more weeks cost?", label: "cost of delay", under: 0 },
    ]);
  });

  it("a point may go to the top level or under another top-level point", () => {
    const detached = without((e) => e.source === P1 && e.relation === "supports", [P1, EV1, EV2]);
    const targets = connectTargets(spine(detached, []), "point");
    expect(targets.map((t) => t.id)).toEqual([MAIN, P2, P3]);
    expect(targets[0]?.label).toBe("Top-level point");
    // The board numbers the points it shows, so with P1 away P2 is point 1. Labels are cut at 48 characters.
    expect(targets[1]?.label).toBe("Under point 1: Cutting over on the original date would cost mo…");
  });

  it("support and missing details may go under any point on the board", () => {
    const loose = without((e) => e.target === P1 && e.relation === "supports", [EV1, EV2]);
    const board = spine(loose, []);
    // P1 is still on the board, so the support that lost it can go back under it.
    expect(connectTargets(board, "evidence").map((t) => t.id)).toEqual([P1, P2, P3]);
    expect(connectTargets(board, "gap").map((t) => t.id)).toEqual([P1, P2, P3]);
    expect(connectTargets(board, "evidence")[0]?.label).toBe("Point 1: The billing data is not ready for a 14 January …");
  });
});
