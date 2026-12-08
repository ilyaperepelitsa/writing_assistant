import type { BoardView } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import email from "./fixtures/email-board.json";
import letter from "./fixtures/letter-board.json";
import { checklist, entryOf, mapInfo, mapNodeLabel, paragraphOwner, placeOf, quoteNumbers } from "./mapSelectors";
import { spine } from "./selectors";

const E = email as unknown as BoardView;
const L = letter as unknown as BoardView;

describe("what a map node says about itself (8.3)", () => {
  it("has one entry for every graph node and every source", () => {
    for (const view of [E, L]) {
      const info = mapInfo(view, []);
      expect([...info.keys()].sort()).toEqual(
        [...view.graph.nodes.map((n) => n.id), ...view.graph.sources.map((s) => s.id)].sort(),
      );
    }
  });

  it("names a source by its label with its quote count", () => {
    const source = mapInfo(E, []).get("src_628c71be1161")!;
    expect(source).toMatchObject({ kind: "source", text: "Cutover notes", line: "3 quotes" });
  });

  it("says in words where a piece of support is from", () => {
    const quoted = mapInfo(E, []).get("ev_bdb0a361d7d5")!;
    expect(quoted).toMatchObject({ kind: "evidence", line: "Quoted", suggested: false });
    const suggested = mapInfo(L, []).get("ev_f345ff27f3f9")!;
    expect(suggested).toMatchObject({ line: "Suggested by ChatGPT", suggested: true });
  });

  it("gives a point its paragraph and its support count; point C has nothing yet", () => {
    const c = mapInfo(E, []).get("pt_d33fdd1d3346")!;
    expect(c).toMatchObject({ kind: "point", line: "Paragraph 4 of 5", support: { have: 0 } });
    expect(c.supportWords).toBe("nothing yet");
  });

  it("calls the main point the opening paragraph and the ask the closing one", () => {
    const info = mapInfo(E, []);
    expect(info.get("mp_dca09f0fd5a8")!.line).toBe("Opening paragraph");
    expect(info.get("ask_b6b830741ef2")!.line).toBe("Closing paragraph");
  });

  it("gives a gap its label and its question", () => {
    expect(mapInfo(E, []).get("gap_80a79cfa0e26")).toMatchObject({
      kind: "gap",
      text: "cost of delay",
      question: "What would two more weeks cost?",
      editable: false,
    });
  });

  it("says in words whether a requirement is answered", () => {
    const info = mapInfo(L, []);
    expect(info.get("rq_d05d437057f7")).toMatchObject({ status: "unanswered", line: "No point answers this yet." });
    expect(info.get("rq_1130ec88ebe8")).toMatchObject({ status: "answered", line: "Answered in paragraph 2" });
  });

  it("shows the words the writer has typed and the server has not answered", () => {
    const info = mapInfo(E, [{ id: "pt_d33fdd1d3346", text: "A new thought" }] as never);
    expect(info.get("pt_d33fdd1d3346")).toMatchObject({ text: "A new thought", unsent: true });
  });
});

describe("the numbers of the quotes (the same as Copy with sources)", () => {
  it("numbers the quotes of E1 1 to 3 in order of first use in the draft", () => {
    const numbers = quoteNumbers(E);
    expect(numbers.list.map((q) => q.number)).toEqual([1, 2, 3]);
    expect(numbers.list.map((q) => q.evidenceId)).toEqual(["ev_bdb0a361d7d5", "ev_db5d3487a371", "ev_77a2652e56eb"]);
    expect(numbers.list[0]!.sourceLabel).toBe("Cutover notes");
  });

  it("puts the number after each sentence that rests on a quote", () => {
    const numbers = quoteNumbers(E);
    expect(numbers.after.get("p_pt_5dd60ed619f4.s2")).toEqual([1]);
    expect(numbers.after.get("p_pt_5dd60ed619f4.s3")).toEqual([2]);
    expect(numbers.after.get("p_pt_ed0ce401cb56.s2")).toEqual([3]);
    expect(numbers.after.get("p_pt_5dd60ed619f4.s1")).toBeUndefined();
  });

  it("lists evidence the writer typed as stated, with no source", () => {
    const stated = structuredClone(E) as BoardView;
    const node = stated.graph.nodes.find((n) => n.id === "ev_bdb0a361d7d5")!;
    node.quote = null;
    node.basis = "stated";
    const first = quoteNumbers(stated).list[0]!;
    expect(first).toMatchObject({ number: 1, stated: true, sourceLabel: null });
  });
});

describe("where a node sits among its siblings, for the node menu", () => {
  it("knows a point's siblings, its support and a piece of support's siblings", () => {
    const rows = spine(E, []);
    expect(placeOf(rows, "pt_ed0ce401cb56")).toEqual({
      siblings: ["pt_5dd60ed619f4", "pt_ed0ce401cb56", "pt_d33fdd1d3346"],
      nested: false,
      pieces: 1,
    });
    expect(placeOf(rows, "ev_bdb0a361d7d5")).toEqual({
      siblings: ["ev_bdb0a361d7d5", "ev_db5d3487a371"],
      nested: false,
      pieces: 0,
    });
  });

  it("has no place for a source, a gap or a requirement", () => {
    const rows = spine(L, []);
    expect(placeOf(rows, "src_3e8902b5e491")).toBeNull();
    expect(placeOf(rows, "gap_56997b68b94e")).toBeNull();
    expect(placeOf(rows, "rq_d05d437057f7")).toBeNull();
  });
});

describe("a map node's name for a screen reader", () => {
  it("says what it is, its words, and where it stands", () => {
    const info = mapInfo(E, []);
    expect(mapNodeLabel(info.get("pt_ed0ce401cb56")!)).toBe(
      `Point: ${info.get("pt_ed0ce401cb56")!.text}. ${info.get("pt_ed0ce401cb56")!.line}. ${info.get("pt_ed0ce401cb56")!.supportWords}`,
    );
    expect(mapNodeLabel(info.get("ev_bdb0a361d7d5")!)).toBe(
      `Support: ${info.get("ev_bdb0a361d7d5")!.text}. ${info.get("ev_bdb0a361d7d5")!.line}`,
    );
  });

  it("gives a missing detail its question, and a source its quote count", () => {
    const gap = [...mapInfo(E, []).values()].find((i) => i.kind === "gap")!;
    expect(mapNodeLabel(gap)).toBe(`Missing detail: ${gap.text}. ${gap.question}`);
    const source = [...mapInfo(E, []).values()].find((i) => i.kind === "source")!;
    expect(mapNodeLabel(source)).toBe(`Source: ${source.text}. ${source.line}`);
  });
});

describe("what Document mode needs to know about a paragraph (8.3)", () => {
  it("knows the point a paragraph was written from; the greeting and sign-off have none", () => {
    expect(paragraphOwner(E, "p_pt_ed0ce401cb56")).toBe("pt_ed0ce401cb56");
    expect(paragraphOwner(E, "p_mp_dca09f0fd5a8")).toBe("mp_dca09f0fd5a8");
    expect(paragraphOwner(E, "p_greeting")).toBeNull();
    expect(paragraphOwner(E, "p_signoff")).toBeNull();
    expect(paragraphOwner(E, "p_nothing")).toBeNull();
  });

  it("falls back to the outline for a paragraph not written yet", () => {
    const draft = E.draft!;
    const unwritten = { ...E, draft: { ...draft, paragraphs: draft.paragraphs.filter((p) => p.id !== "p_pt_d33fdd1d3346") } };
    expect(paragraphOwner(unwritten as BoardView, "p_pt_d33fdd1d3346")).toBe("pt_d33fdd1d3346");
  });

  it("finds a row of the board by the id of its node: main point, point, ask", () => {
    const rows = spine(E, []);
    expect(entryOf(rows, "mp_dca09f0fd5a8")?.kind).toBe("main_point");
    expect(entryOf(rows, "pt_ed0ce401cb56")?.kind).toBe("point");
    expect(entryOf(rows, "ask_b6b830741ef2")?.kind).toBe("ask");
    expect(entryOf(rows, "ev_bdb0a361d7d5")).toBeNull();
  });

  it("lists the requirements of a letter in the posting's order, each with its line in words", () => {
    expect(checklist(E)).toEqual([]);
    expect(checklist(L).map((r) => [r.status, r.line])).toEqual([
      ["answered", "Answered in paragraph 2"],
      ["answered", "Answered in paragraph 3"],
      ["unanswered", "Not answered yet"],
    ]);
    expect(checklist(L)[0].text).toMatch(/^5\+ years building production d/);
  });
});
