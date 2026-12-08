import type { BoardView, GraphSummary } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import email from "./fixtures/email-board.json";
import {
  cardAction,
  lengthLine,
  moveChange,
  nodeForSentence,
  readerLine,
  sentencesForNode,
  spine,
  threadColour,
  threadOf,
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
