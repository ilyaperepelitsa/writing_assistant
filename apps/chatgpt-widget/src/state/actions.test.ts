import type { BoardView, DraftResult, GraphSummary, NodeStyle } from "@writing-assistant/contracts";
import { describe, expect, it, vi } from "vitest";
import type { Bridge } from "../bridge/types";
import { NOTICES } from "../copy";
import { BridgeError } from "../lib/codes";
import { createActions } from "./actions";
import email from "./fixtures/email-board.json";
import type { Action } from "./reducer";

const SUMMARY = { session_id: "s1", version: 4 } as GraphSummary;
const VIEW = {
  session_id: "s1",
  version: 4,
  summary: SUMMARY,
  graph: {
    nodes: [
      { id: "M1", kind: "main_point", text: "Move the date." },
      { id: "A1", kind: "point", text: "Old wording" },
    ],
  },
} as unknown as BoardView;
const AFTER = { ...VIEW, version: 5 } as BoardView;

function setup(callTool: Bridge["callTool"], extra: Partial<Bridge> = {}, view: BoardView | null = VIEW) {
  const dispatched: Action[] = [];
  const bridge: Bridge = {
    kind: "dev",
    ready: async () => ({ theme: "light", displayMode: "inline", availableModes: ["inline"], locale: "en" }),
    onToolResult: () => {},
    onHostChange: () => {},
    callTool,
    setDisplayMode: async (mode) => mode,
    copy: async () => true,
    loadViewState: () => null,
    saveViewState: () => {},
    tellModel: async () => "sent",
    say: async () => "sent",
    onTeardown: () => {},
    ...extra,
  };
  const actions = createActions(bridge, (a) => dispatched.push(a), () => SUMMARY, () => view);
  return { actions, dispatched };
}

describe("card actions", () => {
  it("Open editor asks the host for full screen and records the mode it granted", async () => {
    const setDisplayMode = vi.fn(async () => "fullscreen" as const);
    const { actions, dispatched } = setup(vi.fn(), { setDisplayMode });
    await actions.openEditor();
    expect(setDisplayMode).toHaveBeenCalledWith("fullscreen");
    expect(dispatched).toEqual([{ type: "host", change: { displayMode: "fullscreen" } }]);
  });

  it("Update draft sends the version of the view it shows, loads the board it made, and says what changed", async () => {
    const result = {
      summary: { ...SUMMARY, version: 5 },
      update: { revision_id: "r2", changed: ["p1"], kept: ["p2", "p3"], removed: [], rejected: [], words: 80, findings: [] },
      text: "x",
    } as unknown as DraftResult;
    const callTool = vi.fn(async (name: string) =>
      name === "update_draft" ? result : AFTER,
    ) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.updateDraft();
    expect(callTool).toHaveBeenNthCalledWith(1, "update_draft", { session_id: "s1", expected_version: 4 });
    expect(callTool).toHaveBeenNthCalledWith(2, "board_load", { session_id: "s1" });
    expect(dispatched).toEqual([
      { type: "writing" },
      { type: "board", view: AFTER },
      { type: "updated", changed: ["p1"], notice: "Draft updated. 1 paragraph rewritten, 2 unchanged." },
    ]);
  });

  it("Copy draft copies the text of the draft the board holds", async () => {
    const view = { draft: { text: "Hi Dana,\n\nThe date moves." } } as BoardView;
    const callTool = vi.fn(async () => view) as unknown as Bridge["callTool"];
    const copy = vi.fn(async () => true);
    const { actions, dispatched } = setup(callTool, { copy });
    await actions.copyDraft();
    expect(callTool).toHaveBeenCalledWith("board_load", { session_id: "s1" });
    expect(copy).toHaveBeenCalledWith("Hi Dana,\n\nThe date moves.");
    expect(dispatched).toEqual([{ type: "notice", text: "Draft copied." }]);
  });

  it("says so when the host would not let it copy", async () => {
    const view = { draft: { text: "x" } } as BoardView;
    const callTool = vi.fn(async () => view) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool, { copy: async () => false });
    await actions.copyDraft();
    expect(dispatched).toEqual([
      { type: "failed", error: { code: "copy_failed", message: "Copy was refused." } },
    ]);
  });

  it("a failed update is recorded with the server's code and ends the writing", async () => {
    const error = new BridgeError("unknown_session", "Error executing tool update_draft: unknown_session: gone");
    const callTool = vi.fn(async () => {
      throw error;
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.updateDraft();
    expect(dispatched).toEqual([
      { type: "writing" },
      { type: "failed", error: { code: "unknown_session", message: error.message } },
    ]);
  });

  it("after a version conflict it shows the latest board before saying so", async () => {
    const callTool = vi.fn(async (name: string) => {
      if (name === "update_draft") throw new BridgeError("version_conflict", "version_conflict: expected 4, current 6");
      return { ...VIEW, version: 6 };
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.updateDraft();
    expect(callTool).toHaveBeenLastCalledWith("board_load", { session_id: "s1" });
    expect(dispatched).toEqual([
      { type: "writing" },
      { type: "board", view: { ...VIEW, version: 6 } },
      { type: "failed", error: { code: "version_conflict", message: "version_conflict: expected 4, current 6" } },
    ]);
  });

  it("selecting a requirement of the posting is a plain change of what is shown", () => {
    const { actions, dispatched } = setup(vi.fn());
    actions.selectRequirement("R3");
    actions.selectRequirement(null);
    expect(dispatched).toEqual([
      { type: "requirement", id: "R3" },
      { type: "requirement", id: null },
    ]);
  });

  it("selecting a sentence and opening the drawer are plain changes of what is shown", () => {
    const { actions, dispatched } = setup(vi.fn());
    actions.select("p1.s1");
    actions.select(null);
    actions.showSources(true);
    expect(dispatched).toEqual([
      { type: "select", id: "p1.s1" },
      { type: "select", id: null },
      { type: "sources", open: true },
    ]);
  });

  it("Show changes and Show words not in your graph are plain changes of what is shown", () => {
    const { actions, dispatched } = setup(vi.fn());
    actions.show("changes", true);
    actions.show("added", true);
    actions.show("changes", false);
    expect(dispatched).toEqual([
      { type: "show", what: "changes", on: true },
      { type: "show", what: "added", on: true },
      { type: "show", what: "changes", on: false },
    ]);
  });
});

function boardTool(result: BoardView | Error) {
  return vi.fn(async () => {
    if (result instanceof Error) throw result;
    return result;
  }) as unknown as Bridge["callTool"];
}

describe("board edits (5.8)", () => {
  it("loads the board", async () => {
    const callTool = boardTool(VIEW);
    const { actions, dispatched } = setup(callTool);
    await actions.loadBoard();
    expect(callTool).toHaveBeenCalledWith("board_load", { session_id: "s1" });
    expect(dispatched).toEqual([{ type: "board", view: VIEW }]);
  });

  it("rewording shows the new text at once, sends one edit at the view's version, then takes the view that returns", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.edit("A1", "New wording");
    expect(dispatched).toEqual([
      { type: "pending", edit: { id: "A1", text: "New wording" } },
      { type: "board", view: AFTER },
    ]);
    expect(callTool).toHaveBeenCalledTimes(1);
    expect(callTool).toHaveBeenCalledWith("board_edit", {
      session_id: "s1",
      expected_version: 4,
      changes: [{ op: "edit", id: "A1", text: "New wording" }],
    });
  });

  it("sends the text without the spaces round it", async () => {
    const callTool = boardTool(AFTER);
    const { actions } = setup(callTool);
    await actions.edit("A1", "  New wording \n");
    expect(callTool).toHaveBeenCalledWith("board_edit", expect.objectContaining({
      changes: [{ op: "edit", id: "A1", text: "New wording" }],
    }));
  });

  it("does nothing when the words did not change", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.edit("A1", "Old wording ");
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([]);
  });

  it("will not send empty words and keeps what was typed", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.edit("A1", "   ");
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([
      {
        type: "failed",
        error: { code: "empty_text", message: "A point needs words.", at: "A1" },
        unsent: { id: "A1", text: "   " },
      },
    ]);
  });

  it("when the server refuses, the failure carries the code, the place and the unsent text", async () => {
    const refusal = new BridgeError("text_too_long", "Error executing tool board_edit: text_too_long: 612");
    const { actions, dispatched } = setup(boardTool(refusal));
    await actions.edit("A1", "A very long wording");
    expect(dispatched).toEqual([
      { type: "pending", edit: { id: "A1", text: "A very long wording" } },
      {
        type: "failed",
        error: { code: "text_too_long", message: refusal.message, at: "A1" },
        unsent: { id: "A1", text: "A very long wording" },
      },
    ]);
  });

  it("on a version conflict it reloads the board and keeps the unsent text", async () => {
    const latest = { ...VIEW, version: 6 } as BoardView;
    const conflict = new BridgeError("version_conflict", "version_conflict: expected 4, current 6");
    const callTool = vi.fn(async (name: string) => {
      if (name === "board_edit") throw conflict;
      return latest;
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.edit("A1", "My wording");
    expect(callTool).toHaveBeenLastCalledWith("board_load", { session_id: "s1" });
    expect(dispatched).toEqual([
      { type: "pending", edit: { id: "A1", text: "My wording" } },
      { type: "board", view: latest },
      {
        type: "failed",
        error: { code: "version_conflict", message: conflict.message, at: "A1" },
        unsent: { id: "A1", text: "My wording" },
      },
    ]);
  });

  it("does nothing while there is no board", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool, {}, null);
    await actions.edit("A1", "New wording");
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([]);
  });

  it("filling a gap marks it busy, then takes the view that returns", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.fillGap("G1", "Friday 5 pm");
    expect(dispatched).toEqual([{ type: "busy", id: "G1" }, { type: "board", view: AFTER }]);
    expect(callTool).toHaveBeenCalledWith("board_edit", {
      session_id: "s1",
      expected_version: 4,
      changes: [{ op: "fill_gap", id: "G1", text: "Friday 5 pm" }],
    });
  });

  it("confirming and removing send their one change", async () => {
    const callTool = boardTool(AFTER);
    const { actions } = setup(callTool);
    await actions.confirm("E1");
    await actions.remove("E1");
    expect(callTool).toHaveBeenNthCalledWith(1, "board_edit", expect.objectContaining({
      changes: [{ op: "confirm", id: "E1" }],
    }));
    expect(callTool).toHaveBeenNthCalledWith(2, "board_edit", expect.objectContaining({
      changes: [{ op: "remove", id: "E1", children: "detach" }],
    }));
  });

  it("a new point goes under the main point, and support goes under its point", async () => {
    const callTool = boardTool(AFTER);
    const { actions } = setup(callTool);
    await actions.addPoint("Support is staffed");
    await actions.addSupport("A1", "Two analysts are free");
    expect(callTool).toHaveBeenNthCalledWith(1, "board_edit", expect.objectContaining({
      changes: [{ op: "add_point", text: "Support is staffed", parent: "M1" }],
    }));
    expect(callTool).toHaveBeenNthCalledWith(2, "board_edit", expect.objectContaining({
      changes: [{ op: "add_evidence", text: "Two analysts are free", supports: ["A1"] }],
    }));
  });

  it("a point added for a requirement addresses it, and its words are kept under that requirement's key", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.addPoint("I already mentor the engineers around me.", "R3");
    expect(dispatched[0]).toEqual({ type: "busy", id: "answer:R3" });
    expect(callTool).toHaveBeenCalledWith("board_edit", expect.objectContaining({
      changes: [
        {
          op: "add_point",
          text: "I already mentor the engineers around me.",
          parent: "M1",
          addresses: ["R3"],
        },
      ],
    }));

    const refused = boardTool(new BridgeError("text_too_long", "text_too_long: over 600"));
    const again = setup(refused);
    await again.actions.addPoint("A".repeat(700), "R3");
    expect(again.dispatched[1]).toMatchObject({
      type: "failed",
      error: { code: "text_too_long", at: "answer:R3" },
      unsent: { id: "answer:R3" },
    });
  });

  it("support typed for a point is kept under its own key, never the point's text", async () => {
    const refused = new BridgeError("text_too_long", "text_too_long: over 600");
    const callTool = boardTool(refused);
    const { actions, dispatched } = setup(callTool);
    await actions.addSupport("A1", "A".repeat(700));
    expect(dispatched[0]).toEqual({ type: "busy", id: "support:A1" });
    expect(dispatched[1]).toMatchObject({
      type: "failed",
      error: { code: "text_too_long", at: "support:A1" },
      unsent: { id: "support:A1" },
    });
  });

  it("empty support says so at the support field, not at the point", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.addSupport("A1", "   ");
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([
      {
        type: "failed",
        error: { code: "empty_text", message: "A point needs words.", at: "support:A1" },
        unsent: { id: "support:A1", text: "   " },
      },
    ]);
  });

  it("a quoted passage backs a point: the words are the passage, the quote carries its context", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    const passage = {
      sourceId: "src_628c71",
      quote: {
        start: 333,
        end: 388,
        exact: "Support has no trained cover for the week of 11 January",
        prefix: "so billing is not ready. ",
        suffix: ". Vendor says the ledger fix",
        locator: "chars:333-388",
      },
    };
    const next = await actions.addQuote("A1", passage);
    expect(next).toBe(AFTER);
    expect(dispatched[0]).toEqual({ type: "busy", id: "support:A1" });
    expect(callTool).toHaveBeenCalledWith("board_edit", expect.objectContaining({
      changes: [
        {
          op: "add_evidence",
          text: "Support has no trained cover for the week of 11 January",
          supports: ["A1"],
          quote: {
            source: "src_628c71",
            exact: "Support has no trained cover for the week of 11 January",
            prefix: "so billing is not ready. ",
            suffix: ". Vendor says the ledger fix",
          },
        },
      ],
    }));
    // The passage is spent, and the point no longer waits for one.
    expect(dispatched).toContainEqual({ type: "passage", passage: null });
    expect(dispatched).toContainEqual({ type: "quoting", id: null });
  });

  it("a refused quote keeps the passage, so the writer can try it again", async () => {
    const callTool = boardTool(new BridgeError("quote_ambiguous", "quote_ambiguous: January"));
    const { actions, dispatched } = setup(callTool);
    const passage = {
      sourceId: "src_1",
      quote: { start: 1, end: 8, exact: "January", prefix: "", suffix: "", locator: "chars:1-8" },
    };
    expect(await actions.addQuote("A1", passage)).toBeNull();
    expect(dispatched).toContainEqual(
      expect.objectContaining({ type: "failed", error: expect.objectContaining({ code: "quote_ambiguous", at: "support:A1" }) }),
    );
    expect(dispatched).not.toContainEqual({ type: "passage", passage: null });
  });

  it("moving sends the change it is given", async () => {
    const callTool = boardTool(AFTER);
    const { actions, dispatched } = setup(callTool);
    await actions.move({ op: "move", id: "A1", first: true });
    expect(dispatched[0]).toEqual({ type: "busy", id: "A1" });
    expect(callTool).toHaveBeenCalledWith("board_edit", expect.objectContaining({
      changes: [{ op: "move", id: "A1", first: true }],
    }));
  });

  it("a refused change that is not a text edit reloads on conflict and says where", async () => {
    const callTool = boardTool(new BridgeError("not_a_sibling", "not_a_sibling: X is not beside A1"));
    const { actions, dispatched } = setup(callTool);
    await actions.move({ op: "move", id: "A1", after: "X" });
    expect(dispatched.at(-1)).toEqual({
      type: "failed",
      error: { code: "not_a_sibling", message: "not_a_sibling: X is not beside A1", at: "A1" },
    });
  });
});

describe("role and style (5.6)", () => {
  const BOARD = email as unknown as BoardView;
  const P1 = "pt_5dd60ed619f4";
  const NEXT = { ...BOARD, version: BOARD.version + 1 } as BoardView;
  const STYLE: NodeStyle = {
    note: "Lead with the number.",
    sentences: null,
    words_per_sentence: { min: 8, max: 24 },
    support: null,
    emphasis: null,
  };

  it("choosing a role sends it as an edit, and the role it already follows as auto", async () => {
    const callTool = boardTool(NEXT);
    const { actions, dispatched } = setup(callTool, {}, BOARD);
    await actions.setRole(P1, "sentence");
    await actions.setRole(P1, "paragraph");
    expect(dispatched[0]).toEqual({ type: "busy", id: P1 });
    expect(callTool).toHaveBeenNthCalledWith(1, "board_edit", {
      session_id: BOARD.session_id,
      expected_version: BOARD.version,
      changes: [{ op: "edit", id: P1, doc_role: "sentence" }],
    });
    expect(callTool).toHaveBeenNthCalledWith(2, "board_edit", expect.objectContaining({
      changes: [{ op: "edit", id: P1, doc_role: "auto" }],
    }));
  });

  it("a node's style goes out whole, because the server replaces it", async () => {
    const callTool = boardTool(NEXT);
    const { actions, dispatched } = setup(callTool, {}, BOARD);
    await actions.setNodeStyle(P1, STYLE);
    expect(callTool).toHaveBeenCalledWith("board_edit", {
      session_id: BOARD.session_id,
      expected_version: BOARD.version,
      changes: [{ op: "set_style", id: P1, style: STYLE }],
    });
    // The popover stays where it is: no busy state, only the view that comes back.
    expect(dispatched).toEqual([{ type: "board", view: NEXT }]);
  });

  it("presses made while one is on its way are folded into the last, sent after it, one at a time", async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const callTool = vi.fn(async (_name: string, args: { changes: { style: NodeStyle }[] }) => {
      order.push(`start ${args.changes[0]?.style.note}`);
      if (order.length === 1) await gate;
      order.push(`end ${args.changes[0]?.style.note}`);
      return NEXT;
    }) as unknown as Bridge["callTool"];
    const { actions } = setup(callTool, {}, BOARD);
    const all = [
      actions.setNodeStyle(P1, { ...STYLE, note: "a" }),
      actions.setNodeStyle(P1, { ...STYLE, note: "b" }),
      actions.setNodeStyle(P1, { ...STYLE, note: "c" }),
    ];
    release();
    await Promise.all(all);
    expect(order).toEqual(["start a", "end a", "start c", "end c"]);
  });

  it("a style that is still on its way is what a panel opened meanwhile starts from", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const callTool = vi.fn(async () => {
      await gate;
      return NEXT;
    }) as unknown as Bridge["callTool"];
    const { actions } = setup(callTool, {}, BOARD);
    expect(actions.pendingStyle(P1)).toBeUndefined();
    const sent = actions.setNodeStyle(P1, { ...STYLE, note: "a" });
    // Waiting its turn, then on its way: the view the panel would read is still the old one.
    expect(actions.pendingStyle(P1)).toEqual({ ...STYLE, note: "a" });
    const folded = actions.setNodeStyle(P1, { ...STYLE, note: "b" });
    expect(actions.pendingStyle(P1)).toEqual({ ...STYLE, note: "b" });
    expect(actions.pendingStyle("another")).toBeUndefined();
    release();
    await Promise.all([sent, folded]);
    // The view has come back: it is the truth again.
    expect(actions.pendingStyle(P1)).toBeUndefined();
  });

  it("an out-of-bounds style comes back as a failure at that node", async () => {
    const callTool = boardTool(new BridgeError("style_out_of_bounds", "style_out_of_bounds: 20 sentences"));
    const { actions, dispatched } = setup(callTool, {}, BOARD);
    await actions.setNodeStyle(P1, STYLE);
    expect(dispatched.at(-1)).toEqual({
      type: "failed",
      error: { code: "style_out_of_bounds", message: "style_out_of_bounds: 20 sentences", at: P1 },
    });
  });

  it("the document's style goes without a node, with only what changed", async () => {
    const callTool = boardTool(NEXT);
    const { actions, dispatched } = setup(callTool, {}, BOARD);
    const accepted = await actions.setDocStyle({ target_words: { min: 60, max: 100 }, greeting: "Hello Dana," });
    expect(accepted).toBe(true);
    expect(dispatched[0]).toEqual({ type: "busy", id: "style-sheet" });
    expect(callTool).toHaveBeenCalledWith("board_edit", {
      session_id: BOARD.session_id,
      expected_version: BOARD.version,
      changes: [{ op: "set_style", style: { target_words: { min: 60, max: 100 }, greeting: "Hello Dana," } }],
    });
  });

  it("says no when the server refused the document's style", async () => {
    const callTool = boardTool(new BridgeError("style_out_of_bounds", "style_out_of_bounds: 700"));
    const { actions, dispatched } = setup(callTool, {}, BOARD);
    expect(await actions.setDocStyle({ target_words: { min: 60, max: 700 } })).toBe(false);
    expect(dispatched.at(-1)).toMatchObject({ type: "failed", error: { code: "style_out_of_bounds", at: "style-sheet" } });
  });

  it("does nothing for a document style that changes nothing", async () => {
    const callTool = boardTool(NEXT);
    const { actions } = setup(callTool, {}, BOARD);
    expect(await actions.setDocStyle({})).toBe(true);
    expect(callTool).not.toHaveBeenCalled();
  });
});

describe("trace the other way (5.8)", () => {
  const WRITTEN = {
    ...VIEW,
    draft: {
      paragraphs: [{ id: "p1", sentences: [{ id: "p1.s1", node_id: "A1", links: [] }] }],
    },
  } as unknown as BoardView;

  it("selects a node that has sentences in the draft", () => {
    const { actions, dispatched } = setup(vi.fn(), {}, WRITTEN);
    expect(actions.traceNode("A1")).toBe(true);
    expect(dispatched).toEqual([{ type: "node", id: "A1" }]);
  });

  it("says nothing was selected for a node the draft does not say yet", () => {
    const { actions, dispatched } = setup(vi.fn(), {}, WRITTEN);
    expect(actions.traceNode("M1")).toBe(false);
    expect(dispatched).toEqual([]);
  });
});

describe("the map's actions (8.3)", () => {
  const BOARD = email as unknown as BoardView;
  const edit = (callTool: Bridge["callTool"]) => setup(callTool, {}, BOARD);

  it("switching mode, dragging a node and tidying only tell the reducer", () => {
    const callTool = vi.fn() as unknown as Bridge["callTool"];
    const { actions, dispatched } = edit(callTool);
    actions.setMode("map");
    actions.moveNode("pt_ed0ce401cb56", { x: 3, y: 4 });
    actions.tidy();
    expect(dispatched).toEqual([
      { type: "mode", mode: "map" },
      { type: "mapPosition", id: "pt_ed0ce401cb56", at: { x: 3, y: 4 } },
      { type: "tidy" },
    ]);
    expect(callTool).not.toHaveBeenCalled();
  });

  it("picking a node on the map selects any node, even one the draft does not write", () => {
    const callTool = vi.fn() as unknown as Bridge["callTool"];
    const { actions, dispatched } = edit(callTool);
    actions.pickNode("gap_80a79cfa0e26");
    actions.pickNode(null);
    expect(dispatched).toEqual([
      { type: "node", id: "gap_80a79cfa0e26" },
      { type: "node", id: null },
    ]);
  });

  it("connects support to a point as `supports`, whichever end the writer dragged from", async () => {
    const callTool = vi.fn(async () => BOARD) as unknown as Bridge["callTool"];
    const { actions } = edit(callTool);
    await actions.connect("ev_bdb0a361d7d5", "pt_ed0ce401cb56");
    await actions.connect("pt_ed0ce401cb56", "ev_bdb0a361d7d5");
    const change = { op: "connect", source: "ev_bdb0a361d7d5", target: "pt_ed0ce401cb56", relation: "supports" };
    expect(callTool).toHaveBeenNthCalledWith(1, "board_edit", {
      session_id: BOARD.session_id,
      expected_version: BOARD.version,
      changes: [change],
    });
    // The second drag ran the other way and sends the same change.
    expect(callTool).toHaveBeenNthCalledWith(2, "board_edit", expect.objectContaining({ changes: [change] }));
  });

  it("connects a point to a requirement as `addresses`", async () => {
    const letter = (await import("./fixtures/letter-board.json")).default as unknown as BoardView;
    const callTool = vi.fn(async () => letter) as unknown as Bridge["callTool"];
    const { actions } = setup(callTool, {}, letter);
    await actions.connect("rq_d05d437057f7", "pt_6e807079c904");
    expect(callTool).toHaveBeenCalledWith(
      "board_edit",
      expect.objectContaining({
        changes: [{ op: "connect", source: "pt_6e807079c904", target: "rq_d05d437057f7", relation: "addresses" }],
      }),
    );
  });

  it("refuses any other pair before the call, with a toast", async () => {
    const callTool = vi.fn() as unknown as Bridge["callTool"];
    const { actions, dispatched } = edit(callTool);
    expect(await actions.connect("ev_bdb0a361d7d5", "ev_db5d3487a371")).toBeNull();
    expect(await actions.connect("pt_5dd60ed619f4", "pt_ed0ce401cb56")).toBeNull();
    expect(await actions.connect("src_628c71be1161", "pt_ed0ce401cb56")).toBeNull();
    expect(await actions.connect("ev_bdb0a361d7d5", "ev_bdb0a361d7d5")).toBeNull();
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual(Array(4).fill({ type: "notice", text: "These two cannot be connected." }));
  });

  it("does not send a link the graph has already", async () => {
    const callTool = vi.fn() as unknown as Bridge["callTool"];
    const { actions, dispatched } = edit(callTool);
    await actions.connect("ev_bdb0a361d7d5", "pt_5dd60ed619f4");
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([{ type: "notice", text: "These two are connected already." }]);
  });

  it("marks the node busy while a connect is on its way, and shows the board that comes back", async () => {
    const after = { ...BOARD, version: BOARD.version + 1 } as BoardView;
    const callTool = vi.fn(async () => after) as unknown as Bridge["callTool"];
    const { actions, dispatched } = edit(callTool);
    await actions.connect("ev_bdb0a361d7d5", "pt_ed0ce401cb56");
    expect(dispatched).toEqual([
      { type: "busy", id: "ev_bdb0a361d7d5" },
      { type: "board", view: after },
    ]);
  });

  it("disconnects a link by the id of its edge", async () => {
    const callTool = vi.fn(async () => BOARD) as unknown as Bridge["callTool"];
    const { actions } = edit(callTool);
    const edge = BOARD.graph.edges.find((e) => e.source === "ev_bdb0a361d7d5" && e.relation === "supports")!;
    await actions.disconnect(edge.id);
    expect(callTool).toHaveBeenCalledWith(
      "board_edit",
      expect.objectContaining({
        changes: [{ op: "disconnect", source: edge.source, target: edge.target, relation: "supports" }],
      }),
    );
  });

  it("keeps the links the page does not let go of: quotes, missing details and the main point's ask", async () => {
    const callTool = vi.fn() as unknown as Bridge["callTool"];
    const { actions, dispatched } = edit(callTool);
    const needs = BOARD.graph.edges.find((e) => e.relation === "needs")!;
    const leads = BOARD.graph.edges.find((e) => e.relation === "leads_to")!;
    for (const id of [needs.id, leads.id, "quote:src_628c71be1161:ev_db5d3487a371", "no-such-edge"]) {
      expect(await actions.disconnect(id)).toBeNull();
    }
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual(Array(4).fill({ type: "notice", text: "This link cannot be removed." }));
  });
});

describe("history actions (8.4)", () => {
  const ENTRIES = [
    { seq: 4, at: "t4", cause: "restore", channel: "model", summary: "Restored version 1 as version 4.", label: null, graph_version: 5, words: 83, restored_from: 1 },
    { seq: 1, at: "t1", cause: "create", channel: "model", summary: "Created with 3 points.", label: null, graph_version: 1, words: 83, restored_from: null },
  ];
  const READ = { session_id: "s1", current_seq: 4, entries: ENTRIES, compare: null };
  const RESULT = { summary: { ...SUMMARY, version: 5 }, update: { changed: [] }, text: "x" } as unknown as DraftResult;

  it("opens the panel and then asks the server for the list", async () => {
    const callTool = vi.fn(async () => READ) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.openHistory();
    expect(callTool).toHaveBeenCalledWith("get_writing_graph_history", { session_id: "s1", limit: 30 });
    expect(dispatched).toEqual([
      { type: "history", open: true },
      { type: "historyRead", read: READ },
    ]);
  });

  it("closes the panel without asking the server anything", () => {
    const callTool = vi.fn();
    const { actions, dispatched } = setup(callTool as unknown as Bridge["callTool"]);
    actions.closeHistory();
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([{ type: "history", open: false }]);
  });

  it("a failed list is an error on the board, not a thrown one", async () => {
    const callTool = vi.fn(async () => {
      throw new BridgeError("unknown_session", "Error executing tool get_writing_graph_history: unknown_session: gone");
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.openHistory();
    expect(dispatched.at(-1)).toMatchObject({ type: "failed", error: { code: "unknown_session" } });
  });

  it("reloads the list when the board moved on, asking for the open comparison again", async () => {
    const callTool = vi.fn(async () => READ) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.reloadHistory();
    expect(callTool).toHaveBeenLastCalledWith("get_writing_graph_history", { session_id: "s1", limit: 30 });
    await actions.reloadHistory(2);
    expect(callTool).toHaveBeenLastCalledWith("get_writing_graph_history", { session_id: "s1", compare_from: 2, limit: 30 });
    expect(dispatched).toEqual([
      { type: "historyRead", read: READ },
      { type: "historyRead", read: READ },
    ]);
  });

  it("compares a version with the current one by asking for the difference", async () => {
    const withCompare = { ...READ, compare: { from_seq: 1, to_seq: 4 } };
    const callTool = vi.fn(async () => withCompare) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.compareVersion(1);
    expect(callTool).toHaveBeenCalledWith("get_writing_graph_history", { session_id: "s1", compare_from: 1, limit: 30 });
    expect(dispatched).toEqual([{ type: "historyRead", read: withCompare }]);
  });

  it("restores at the version of the board on screen, reloads the board, then says which version it made", async () => {
    const callTool = vi.fn(async (name: string) => {
      if (name === "restore_writing_graph") return RESULT;
      if (name === "board_load") return AFTER;
      return READ;
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.restoreVersion(1);
    expect(callTool).toHaveBeenNthCalledWith(1, "restore_writing_graph", { session_id: "s1", expected_version: 4, seq: 1 });
    expect(callTool).toHaveBeenNthCalledWith(2, "board_load", { session_id: "s1" });
    expect(callTool).toHaveBeenNthCalledWith(3, "get_writing_graph_history", { session_id: "s1", limit: 30 });
    expect(dispatched).toEqual([
      { type: "board", view: AFTER },
      { type: "historySelect", seq: null },
      { type: "historyRead", read: READ },
      { type: "notice", text: "Restored version 1 as version 4." },
    ]);
  });

  it("shows the latest board when the graph moved on while the writer was deciding", async () => {
    const conflict = new BridgeError("version_conflict", "Error executing tool restore_writing_graph: version_conflict: x");
    const callTool = vi.fn(async (name: string) => {
      if (name === "restore_writing_graph") throw conflict;
      return AFTER;
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.restoreVersion(1);
    expect(dispatched).toEqual([
      { type: "board", view: AFTER },
      { type: "failed", error: { code: "version_conflict", message: conflict.message } },
    ]);
  });

  it("names a version, keeps the panel as it is, and says so", async () => {
    const named = { ...READ, entries: [ENTRIES[0], { ...ENTRIES[1], label: "Sent to Dana" }] };
    const callTool = vi.fn(async () => named) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.nameVersion(1, "  Sent to Dana ");
    expect(callTool).toHaveBeenCalledWith("name_writing_graph_version", { session_id: "s1", seq: 1, label: "Sent to Dana" });
    expect(dispatched).toEqual([
      { type: "historyNamed", read: named },
      { type: "notice", text: "Named." },
    ]);
  });

  it("an empty name takes the name away, and says that", async () => {
    const callTool = vi.fn(async () => READ) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    await actions.nameVersion(1, "   ");
    expect(callTool).toHaveBeenCalledWith("name_writing_graph_version", { session_id: "s1", seq: 1, label: "" });
    expect(dispatched.at(-1)).toEqual({ type: "notice", text: "Name removed." });
  });

  it("asks and selects through the reducer, never the server", () => {
    const callTool = vi.fn();
    const { actions, dispatched } = setup(callTool as unknown as Bridge["callTool"]);
    actions.selectVersion(2);
    actions.askHistory("restore");
    actions.askHistory(null);
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([
      { type: "historySelect", seq: 2 },
      { type: "historyAsk", ask: "restore" },
      { type: "historyAsk", ask: null },
    ]);
  });
});

describe("Copy with sources (8.5)", () => {
  const WITH = "Hi Dana,\n\nWe should move the date.[1]\n\nSources\n[1] Cutover notes: \"11 of 38\"";

  it("copies the server's own string, asked for by name", async () => {
    const callTool = vi.fn(async () => ({ summary: SUMMARY, draft_with_sources: WITH })) as unknown as Bridge["callTool"];
    const copy = vi.fn(async () => true);
    const { actions, dispatched } = setup(callTool, { copy });
    await actions.copyWithSources();
    expect(callTool).toHaveBeenCalledWith("get_writing_graph", { session_id: "s1", include: ["draft_with_sources"] });
    expect(copy).toHaveBeenCalledWith(WITH);
    expect(dispatched).toEqual([{ type: "notice", text: "Draft copied with sources." }]);
  });

  it("says there is nothing to copy when there is no draft yet, and does not touch the clipboard", async () => {
    const callTool = vi.fn(async () => ({ summary: SUMMARY, draft_with_sources: null })) as unknown as Bridge["callTool"];
    const copy = vi.fn(async () => true);
    const { actions, dispatched } = setup(callTool, { copy });
    await actions.copyWithSources();
    expect(copy).not.toHaveBeenCalled();
    expect(dispatched).toEqual([{ type: "notice", text: "There is no draft to copy yet." }]);
  });

  it("says so when the host would not let it copy", async () => {
    const callTool = vi.fn(async () => ({ summary: SUMMARY, draft_with_sources: WITH })) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool, { copy: async () => false });
    await actions.copyWithSources();
    expect(dispatched).toEqual([{ type: "failed", error: { code: "copy_failed", message: "Copy was refused." } }]);
  });
});

describe("the model and the board stay in step (4.6)", () => {
  const TOLD = "The writer edited the graph on the board. It is now version 5. Read it again before changing it.";

  it("tells the model in one sentence what version the board is now at, after an edit the server took", async () => {
    const tellModel = vi.fn(async () => "sent" as const);
    const { actions } = setup(boardTool(AFTER), { tellModel });
    await actions.edit("A1", "New wording");
    expect(tellModel).toHaveBeenCalledOnce();
    expect(tellModel).toHaveBeenCalledWith(TOLD);
  });

  it("says nothing when the edit changed nothing or was refused", async () => {
    const tellModel = vi.fn(async () => "sent" as const);
    const same = setup(boardTool(AFTER), { tellModel });
    await same.actions.edit("A1", "Old wording");
    const refused = setup(boardTool(new BridgeError("text_too_long", "text_too_long: 612")), { tellModel });
    await refused.actions.edit("A1", "A very long wording");
    expect(tellModel).not.toHaveBeenCalled();
  });

  it("the edit stands when the host cannot take the update", async () => {
    const tellModel = vi.fn(async () => "unsupported" as const);
    const { actions, dispatched } = setup(boardTool(AFTER), { tellModel });
    await actions.edit("A1", "New wording");
    expect(tellModel).toHaveBeenCalledOnce();
    expect(dispatched).toContainEqual({ type: "board", view: AFTER });
    expect(dispatched.some((a) => a.type === "failed")).toBe(false);
  });

  it("tells the model after a new draft too, at the version of the board it loaded", async () => {
    const result = {
      summary: { ...SUMMARY, version: 5 },
      update: { revision_id: "r2", changed: ["p1"], kept: [], removed: [], rejected: [], words: 80, findings: [] },
      text: "x",
    } as unknown as DraftResult;
    const callTool = vi.fn(async (name: string) =>
      name === "update_draft" ? result : AFTER,
    ) as unknown as Bridge["callTool"];
    const tellModel = vi.fn(async () => "sent" as const);
    const { actions } = setup(callTool, { tellModel });
    await actions.updateDraft();
    expect(tellModel).toHaveBeenCalledWith(TOLD);
  });

  const ASK =
    'In the writing graph, find support for the point "Old wording" in my notes. ' +
    "Quote the exact words. If my notes do not say it, add a gap that asks me for it.";

  it("asks ChatGPT to find support for a point, as the writer, in the words of 4.6", async () => {
    const say = vi.fn(async () => "sent" as const);
    const copy = vi.fn(async () => true);
    const { actions, dispatched } = setup(vi.fn(), { say, copy });
    await actions.askToFindSupport("A1");
    expect(say).toHaveBeenCalledOnce();
    expect(say).toHaveBeenCalledWith(ASK);
    expect(copy).not.toHaveBeenCalled();
    expect(dispatched).toEqual([{ type: "notice", text: "Asked ChatGPT. Its answer comes in the conversation." }]);
  });

  it("when the host will not post it, copies the request and says to paste it", async () => {
    const copy = vi.fn(async () => true);
    const { actions, dispatched } = setup(vi.fn(), { say: async () => "unsupported", copy });
    await actions.askToFindSupport("A1");
    expect(copy).toHaveBeenCalledWith(ASK);
    expect(dispatched).toEqual([
      { type: "notice", text: "This host cannot send it for you. The request is copied: paste it into the conversation." },
    ]);
  });

  it("says so when the host would neither post nor copy it", async () => {
    const { actions, dispatched } = setup(vi.fn(), { say: async () => "unsupported", copy: async () => false });
    await actions.askToFindSupport("A1");
    expect(dispatched).toEqual([{ type: "failed", error: { code: "copy_failed", message: "Copy was refused." } }]);
  });

  it("does nothing for a point that is not on the board", async () => {
    const say = vi.fn(async () => "sent" as const);
    const { actions, dispatched } = setup(vi.fn(), { say });
    await actions.askToFindSupport("nope");
    expect(say).not.toHaveBeenCalled();
    expect(dispatched).toEqual([]);
  });
});

describe("keeping an open editor current (4.6)", () => {
  const idle = () => true;

  it("redraws and says so when the graph moved on elsewhere", async () => {
    const callTool = vi.fn(async () => AFTER) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    expect(await actions.refresh(idle)).toBe(true);
    expect(callTool).toHaveBeenCalledWith("board_load", { session_id: "s1" });
    expect(dispatched).toEqual([
      { type: "board", view: AFTER },
      { type: "notice", text: NOTICES.refreshed },
    ]);
  });

  it("leaves the board alone when nothing changed", async () => {
    const { actions, dispatched } = setup(vi.fn(async () => ({ ...VIEW })) as unknown as Bridge["callTool"]);
    expect(await actions.refresh(idle)).toBe(false);
    expect(dispatched).toEqual([]);
  });

  it("notices a new draft that kept the graph's version", async () => {
    const before = { ...VIEW, draft: { revision_id: "r1" } } as unknown as BoardView;
    const after = { ...VIEW, draft: { revision_id: "r2" } } as unknown as BoardView;
    const { actions, dispatched } = setup(vi.fn(async () => after) as unknown as Bridge["callTool"], {}, before);
    expect(await actions.refresh(idle)).toBe(true);
    expect(dispatched[0]).toEqual({ type: "board", view: after });
  });

  it("waits while the writer is in the middle of something", async () => {
    const { actions, dispatched } = setup(vi.fn(async () => AFTER) as unknown as Bridge["callTool"]);
    expect(await actions.refresh(() => false)).toBe(false);
    expect(dispatched).toEqual([]);
  });

  it("drops a load that a newer board overtook", async () => {
    let view: BoardView = VIEW;
    const dispatched: Action[] = [];
    const callTool = vi.fn(async () => {
      view = { ...AFTER, version: 6 } as BoardView; // the writer's own edit landed meanwhile
      return AFTER;
    }) as unknown as Bridge["callTool"];
    const bridge = { callTool } as unknown as Bridge;
    const actions = createActions(bridge, (a) => dispatched.push(a), () => SUMMARY, () => view);
    expect(await actions.refresh(idle)).toBe(false);
    expect(dispatched).toEqual([]);
  });

  it("stays quiet when the look fails: the next one will try again", async () => {
    const callTool = vi.fn(async () => {
      throw new BridgeError("network", "offline");
    }) as unknown as Bridge["callTool"];
    const { actions, dispatched } = setup(callTool);
    expect(await actions.refresh(idle)).toBe(false);
    expect(dispatched).toEqual([]);
  });

  it("does nothing before the board has loaded", async () => {
    const callTool = vi.fn();
    const { actions, dispatched } = setup(callTool as unknown as Bridge["callTool"], {}, null);
    expect(await actions.refresh(idle)).toBe(false);
    expect(callTool).not.toHaveBeenCalled();
    expect(dispatched).toEqual([]);
  });
});
