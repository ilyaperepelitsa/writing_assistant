import type { BoardView, GraphNode, NodeStyle } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import email from "./fixtures/email-board.json";
import { documentStyle, fullStyle, nodeStyle, RESET_STYLE, roleChange, roleOptions } from "./styling";

const view = email as unknown as BoardView;
const MAIN = "mp_dca09f0fd5a8";
const ASK = "ask_b6b830741ef2";
const P1 = "pt_5dd60ed619f4";
const P3 = "pt_d33fdd1d3346";
const EV = "ev_bdb0a361d7d5";

/** The same board with one node changed, the way the server's view would show it. */
function changed(id: string, patch: Partial<GraphNode>): BoardView {
  const nodes = view.graph.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
  return { ...view, graph: { ...view.graph, nodes } } as BoardView;
}

const styled = (style: Partial<NodeStyle>): Partial<GraphNode> => ({
  style: { note: "", sentences: null, words_per_sentence: null, support: null, emphasis: null, ...style },
});

describe("roleOptions (2.5: what each node can become, 5.6 RolePopover)", () => {
  it("a top-level point can be a paragraph, a sentence of the opening, or left out", () => {
    const options = roleOptions(view, P1);
    expect(options.map((o) => o.role)).toEqual(["paragraph", "sentence", "omit"]);
    expect(options.map((o) => o.label)).toEqual([
      "Its own paragraph",
      "One sentence in the opening",
      "Leave it out of this draft",
    ]);
  });

  it("checks the role the node has, and says which paragraph it leads", () => {
    const options = roleOptions(view, P1);
    expect(options.filter((o) => o.checked).map((o) => o.role)).toEqual(["paragraph"]);
    expect(options[0]?.note).toBe("Leads paragraph 2.");
    expect(options[1]?.note).toBe("Folded into the first paragraph.");
    expect(options[2]?.note).toBe("Kept here, not written.");
    expect(roleOptions(view, P3)[0]?.note).toBe("Leads paragraph 4.");
  });

  it("an explicit role is the checked one", () => {
    const options = roleOptions(changed(P1, { doc_role: "omit" }), P1);
    expect(options.filter((o) => o.checked).map((o) => o.role)).toEqual(["omit"]);
    // A node that is left out leads no paragraph, so it does not claim one.
    expect(options[0]?.note).not.toMatch(/Leads paragraph/);
  });

  it("evidence can be a sentence, a bullet, backing that is not written out, or left out", () => {
    const options = roleOptions(view, EV);
    expect(options.map((o) => o.role)).toEqual(["sentence", "bullet", "backing", "omit"]);
    expect(options.filter((o) => o.checked).map((o) => o.role)).toEqual(["sentence"]);
  });

  it("the main point and the ask have one role each", () => {
    expect(roleOptions(view, MAIN).map((o) => o.role)).toEqual(["opening"]);
    expect(roleOptions(view, ASK).map((o) => o.role)).toEqual(["closing"]);
  });

  it("a point under a point can be a sentence, a bullet, a paragraph, or left out", () => {
    const edges = view.graph.edges.map((e) =>
      e.source === P3 && e.relation === "supports" ? { ...e, target: P1 } : e,
    );
    const nested = { ...view, graph: { ...view.graph, edges } } as BoardView;
    expect(roleOptions(nested, P3).map((o) => o.role)).toEqual(["sentence", "bullet", "paragraph", "omit"]);
    expect(roleOptions(nested, P3).filter((o) => o.checked).map((o) => o.role)).toEqual(["sentence"]);
  });
});

describe("roleChange: what is sent when a role is chosen", () => {
  it("sends auto for the default, so the node keeps following its place", () => {
    expect(roleChange(view, P1, "paragraph")).toEqual({ op: "edit", id: P1, doc_role: "auto" });
    expect(roleChange(view, P1, "sentence")).toEqual({ op: "edit", id: P1, doc_role: "sentence" });
    expect(roleChange(view, EV, "sentence")).toEqual({ op: "edit", id: EV, doc_role: "auto" });
    expect(roleChange(view, EV, "omit")).toEqual({ op: "edit", id: EV, doc_role: "omit" });
  });
});

describe("nodeStyle (2.8: what a node's length and style are, and what it inherits)", () => {
  it("a point that owns a paragraph inherits all three ranges from the document", () => {
    const style = nodeStyle(view, P1);
    expect(style.paragraph).toBe(true);
    expect(style.sentences).toEqual({ range: { min: 1, max: 4 }, inherited: true });
    expect(style.words).toEqual({ range: { min: 6, max: 24 }, inherited: true });
    expect(style.support).toEqual({ range: { min: 1, max: 3 }, inherited: true });
    expect(style.note).toBe("");
    expect(style.overridden).toBe(false);
  });

  it("an override is shown as the node's own, the rest still inherited", () => {
    const style = nodeStyle(
      changed(P1, styled({ words_per_sentence: { min: 8, max: 24 }, note: "Lead with the number." })),
      P1,
    );
    expect(style.words).toEqual({ range: { min: 8, max: 24 }, inherited: false });
    expect(style.sentences.inherited).toBe(true);
    expect(style.note).toBe("Lead with the number.");
    expect(style.overridden).toBe(true);
  });

  it("words in a sentence come from the parent chain before the document", () => {
    const withMain = changed(MAIN, styled({ words_per_sentence: { min: 10, max: 18 } }));
    expect(nodeStyle(withMain, P1).words).toEqual({ range: { min: 10, max: 18 }, inherited: true });
  });

  it("a node written inside a paragraph is asked how many sentences it gets, one by default", () => {
    const style = nodeStyle(changed(P1, { doc_role: "sentence" }), P1);
    expect(style.paragraph).toBe(false);
    expect(style.sentences).toEqual({ range: { min: 1, max: 1 }, inherited: true });
  });
});

describe("fullStyle and RESET_STYLE: set_style on a node replaces the whole style", () => {
  it("a change carries every field the node already has", () => {
    const base = changed(P1, styled({ words_per_sentence: { min: 8, max: 24 }, note: "Lead with the number." }));
    expect(fullStyle(base, P1, { support: { min: 2, max: 3 } })).toEqual({
      note: "Lead with the number.",
      sentences: null,
      words_per_sentence: { min: 8, max: 24 },
      support: { min: 2, max: 3 },
      emphasis: null,
    });
  });

  it("reset clears the note and every range", () => {
    expect(RESET_STYLE).toEqual({
      note: "",
      sentences: null,
      words_per_sentence: null,
      support: null,
      emphasis: null,
    });
  });
});

describe("documentStyle", () => {
  it("is what the Style sheet opens with", () => {
    expect(documentStyle(view)).toEqual({
      brief: "",
      target_words: { min: 80, max: 140 },
      sentences_per_paragraph: { min: 1, max: 4 },
      words_per_sentence: { min: 6, max: 24 },
      support_per_point: { min: 1, max: 3 },
      greeting: "Hi Dana,",
      sign_off: "Thanks,\nSam",
    });
  });
});
