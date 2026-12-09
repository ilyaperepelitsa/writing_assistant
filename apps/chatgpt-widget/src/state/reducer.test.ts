import type { BoardView, GraphSummary } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import { initialState, isIdle, reducer, type HostInfo } from "./reducer";

const HOST: HostInfo = {
  theme: "light",
  displayMode: "inline",
  availableModes: ["inline", "fullscreen"],
  locale: "en",
};

function summary(version: number): GraphSummary {
  return {
    session_id: "s1",
    version,
    doc_type: "email",
    title: "Move the Atlas cutover to 28 January",
    reader: "Dana Okafor, VP Operations",
    main_point: "We should move the Atlas cutover from 14 January to 28 January.",
    points: [],
    ask: { text: "Please approve the 28 January date.", open: 1 },
    requirements: null,
    findings: { problems: 1, open: 2, hints: 0, by_code: { no_support: 1, open_gap: 2 }, top: [] },
    draft: { status: "in_sync", words: 83, target: { min: 80, max: 140 }, out_of_date: 0 },
  };
}

// The reducer reads only `version` and `summary` of a view; the rest is the board's business.
function view(version: number): BoardView {
  return { session_id: "s1", version, summary: summary(version) } as unknown as BoardView;
}

describe("board state", () => {
  it("starts empty, with the host's facts", () => {
    const state = initialState(HOST);
    expect(state.view).toBeNull();
    expect(state.summary).toBeNull();
    expect(state.host).toEqual(HOST);
    expect(state.ui.pending).toEqual([]);
    expect(state.ui.error).toBeNull();
  });

  it("a BoardView replaces the view and clears pending and the error", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(1) });
    state = reducer(state, { type: "pending", edit: { id: "A1", text: "A new wording" } });
    state = reducer(state, { type: "failed", error: { code: "network", message: "offline" } });
    state = reducer(state, { type: "pending", edit: { id: "A1", text: "Again" } });
    expect(state.ui.pending).toHaveLength(1);

    state = reducer(state, { type: "board", view: view(2) });
    expect(state.view?.version).toBe(2);
    expect(state.summary).toEqual(summary(2));
    expect(state.ui.pending).toEqual([]);
    expect(state.ui.error).toBeNull();
  });

  it("a tool result sets the summary and leaves any view alone", () => {
    const withView = reducer(initialState(HOST), { type: "board", view: view(1) });
    const state = reducer(withView, { type: "summary", summary: summary(3) });
    expect(state.summary?.version).toBe(3);
    expect(state.view?.version).toBe(1);
  });

  it("keeps one pending edit per node, the latest", () => {
    let state = reducer(initialState(HOST), { type: "pending", edit: { id: "A1", text: "one" } });
    state = reducer(state, { type: "pending", edit: { id: "B1", text: "other" } });
    state = reducer(state, { type: "pending", edit: { id: "A1", text: "two" } });
    expect(state.ui.pending).toEqual([
      { id: "A1", text: "two" },
      { id: "B1", text: "other" },
    ]);
  });

  it("a failure drops the optimistic edits and records the error", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(1) });
    state = reducer(state, { type: "pending", edit: { id: "A1", text: "x" } });
    state = reducer(state, {
      type: "failed",
      error: { code: "version_conflict", message: "expected 1, current 2" },
    });
    expect(state.ui.pending).toEqual([]);
    expect(state.ui.error).toEqual({ code: "version_conflict", message: "expected 1, current 2" });
    expect(state.view?.version).toBe(1);
  });

  it("keeps a notice until the next board or failure replaces it", () => {
    let state = reducer(initialState(HOST), { type: "notice", text: "Draft updated." });
    expect(state.ui.notice).toBe("Draft updated.");
    state = reducer(state, { type: "failed", error: { code: "network", message: "offline" } });
    expect(state.ui.notice).toBeNull();
    state = reducer(state, { type: "notice", text: "Draft copied." });
    expect(state.ui.error).toBeNull();
    state = reducer(state, { type: "board", view: view(2) });
    expect(state.ui.notice).toBeNull();
  });

  it("an edit that did not save keeps the words the writer typed, and says where it failed", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(1) });
    state = reducer(state, { type: "pending", edit: { id: "A1", text: "A longer wording" } });
    state = reducer(state, {
      type: "failed",
      error: { code: "text_too_long", message: "text_too_long: 612 characters", at: "A1" },
      unsent: { id: "A1", text: "A longer wording" },
    });
    expect(state.ui.pending).toEqual([]);
    expect(state.ui.unsent).toEqual([{ id: "A1", text: "A longer wording" }]);
    expect(state.ui.error?.at).toBe("A1");
  });

  it("a version conflict shows the latest view and still keeps the unsent text", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(4) });
    state = reducer(state, { type: "pending", edit: { id: "A1", text: "My wording" } });
    // What the action dispatches: the reloaded board, then the failure with the text.
    state = reducer(state, { type: "board", view: view(6) });
    state = reducer(state, {
      type: "failed",
      error: { code: "version_conflict", message: "expected 4, current 6", at: "A1" },
      unsent: { id: "A1", text: "My wording" },
    });
    expect(state.view?.version).toBe(6);
    expect(state.summary?.version).toBe(6);
    expect(state.ui.pending).toEqual([]);
    expect(state.ui.unsent).toEqual([{ id: "A1", text: "My wording" }]);
    expect(state.ui.error?.code).toBe("version_conflict");
  });

  it("the next board from the server clears the unsent text", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(1) });
    state = reducer(state, {
      type: "failed",
      error: { code: "text_too_long", message: "x", at: "A1" },
      unsent: { id: "A1", text: "long" },
    });
    state = reducer(state, { type: "board", view: view(2) });
    expect(state.ui.unsent).toEqual([]);
  });

  it("a change that is not a text edit marks its node busy until the board or a failure comes", () => {
    let state = reducer(initialState(HOST), { type: "busy", id: "G1" });
    expect(state.ui.busy).toBe("G1");
    state = reducer(state, { type: "board", view: view(2) });
    expect(state.ui.busy).toBeNull();
    state = reducer(state, { type: "busy", id: "G1" });
    state = reducer(state, { type: "failed", error: { code: "network", message: "offline" } });
    expect(state.ui.busy).toBeNull();
  });

  it("starts on the structure pane and switches to the draft and back", () => {
    let state = initialState(HOST);
    expect(state.ui.pane).toBe("structure");
    state = reducer(state, { type: "pane", pane: "draft" });
    expect(state.ui.pane).toBe("draft");
    state = reducer(state, { type: "board", view: view(1) });
    expect(state.ui.pane).toBe("draft");
  });

  it("merges a change of host facts", () => {
    const state = reducer(initialState(HOST), { type: "host", change: { theme: "dark" } });
    expect(state.host).toEqual({ ...HOST, theme: "dark" });
  });

  it("never changes the state it was given", () => {
    const before = initialState(HOST);
    const frozen = JSON.stringify(before);
    reducer(before, { type: "board", view: view(1) });
    reducer(before, { type: "pending", edit: { id: "A1", text: "x" } });
    reducer(before, { type: "host", change: { theme: "dark" } });
    expect(JSON.stringify(before)).toBe(frozen);
  });
});

describe("the draft pane's state (5.6)", () => {
  const drafted = (version: number, ids: string[]): BoardView =>
    ({
      ...view(version),
      draft: { paragraphs: [{ id: "p1", sentences: ids.map((id) => ({ id })) }] },
    }) as unknown as BoardView;

  it("starts with nothing selected, nothing being written and the drawer shut", () => {
    const { ui } = initialState(HOST);
    expect(ui.selected).toBeNull();
    expect(ui.writing).toBe(false);
    expect(ui.changed).toEqual([]);
    expect(ui.sources).toBe(false);
  });

  it("selects a sentence and clears it again", () => {
    let state = reducer(initialState(HOST), { type: "select", id: "p1.s1" });
    expect(state.ui.selected).toBe("p1.s1");
    state = reducer(state, { type: "select", id: null });
    expect(state.ui.selected).toBeNull();
  });

  it("traces a node the other way, and a sentence and a node do not stay selected together", () => {
    let state = reducer(initialState(HOST), { type: "select", id: "p1.s1" });
    state = reducer(state, { type: "node", id: "A1" });
    expect(state.ui.node).toBe("A1");
    expect(state.ui.selected).toBeNull();
    state = reducer(state, { type: "select", id: "p1.s2" });
    expect(state.ui.node).toBeNull();
    expect(state.ui.selected).toBe("p1.s2");
    state = reducer(state, { type: "node", id: "A1" });
    state = reducer(state, { type: "select", id: null });
    expect(state.ui.node).toBeNull();
  });

  it("keeps a traced node while the next view still has it, and drops it when it is gone", () => {
    const withNodes = (version: number, ids: string[]): BoardView =>
      ({ ...view(version), graph: { nodes: ids.map((id) => ({ id })) } }) as unknown as BoardView;
    let state = reducer(initialState(HOST), { type: "board", view: withNodes(1, ["A1", "B1"]) });
    state = reducer(state, { type: "node", id: "A1" });
    state = reducer(state, { type: "board", view: withNodes(2, ["A1"]) });
    expect(state.ui.node).toBe("A1");
    state = reducer(state, { type: "board", view: withNodes(3, ["B1"]) });
    expect(state.ui.node).toBeNull();
  });

  it("keeps the selection when the next view still has that sentence, and drops it when it is gone", () => {
    let state = reducer(initialState(HOST), { type: "board", view: drafted(1, ["p1.s1", "p1.s2"]) });
    state = reducer(state, { type: "select", id: "p1.s2" });
    state = reducer(state, { type: "board", view: drafted(2, ["p1.s1", "p1.s2"]) });
    expect(state.ui.selected).toBe("p1.s2");
    state = reducer(state, { type: "board", view: drafted(3, ["p1.s1"]) });
    expect(state.ui.selected).toBeNull();
    state = reducer(state, { type: "select", id: "p1.s1" });
    state = reducer(state, { type: "board", view: view(4) });
    expect(state.ui.selected).toBeNull();
  });

  it("selects a requirement of the posting, and drops it when the next view no longer has it", () => {
    const withRequirements = (version: number, ids: string[]) =>
      ({
        ...view(version),
        graph: { nodes: ids.map((id) => ({ id, kind: "requirement" })), edges: [] },
      }) as unknown as BoardView;
    let state = initialState(HOST);
    expect(state.ui.requirement).toBeNull();
    state = reducer(state, { type: "board", view: withRequirements(1, ["R1", "R3"]) });
    state = reducer(state, { type: "requirement", id: "R3" });
    expect(state.ui.requirement).toBe("R3");
    state = reducer(state, { type: "board", view: withRequirements(2, ["R1", "R3"]) });
    expect(state.ui.requirement).toBe("R3");
    state = reducer(state, { type: "board", view: withRequirements(3, ["R1"]) });
    expect(state.ui.requirement).toBeNull();
    state = reducer(state, { type: "requirement", id: "R1" });
    state = reducer(state, { type: "requirement", id: null });
    expect(state.ui.requirement).toBeNull();
  });

  it("is writing from the moment the update starts until it is told or fails, whatever else arrives", () => {
    let state = reducer(initialState(HOST), { type: "writing" });
    expect(state.ui.writing).toBe(true);
    state = reducer(state, { type: "board", view: view(2) });
    expect(state.ui.writing).toBe(true);
    state = reducer(state, { type: "updated", changed: ["p1"], notice: "Draft updated." });
    expect(state.ui.writing).toBe(false);
    state = reducer(state, { type: "writing" });
    state = reducer(state, { type: "failed", error: { code: "network", message: "offline" } });
    expect(state.ui.writing).toBe(false);
  });

  it("records the paragraphs the update rewrote with the notice, and the next board drops them", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(2) });
    state = reducer(state, { type: "updated", changed: ["p1", "p2"], notice: "Draft updated." });
    expect(state.ui.changed).toEqual(["p1", "p2"]);
    expect(state.ui.notice).toBe("Draft updated.");
    expect(state.ui.error).toBeNull();
    state = reducer(state, { type: "board", view: view(3) });
    expect(state.ui.changed).toEqual([]);
  });

  it("keeps the passage selected in a source, and the point it is to back", () => {
    const passage = {
      sourceId: "src_1",
      quote: { start: 333, end: 388, exact: "Support has no trained cover", prefix: "a", suffix: "b", locator: "chars:333-388" },
    };
    expect(initialState(HOST).ui.passage).toBeNull();
    expect(initialState(HOST).ui.quoting).toBeNull();
    let state = reducer(initialState(HOST), { type: "passage", passage });
    expect(state.ui.passage).toEqual(passage);
    state = reducer(state, { type: "quoting", id: "pt_1" });
    expect(state.ui.quoting).toBe("pt_1");
    // Waiting to quote for a point opens the drawer: that is where the passage is chosen.
    expect(state.ui.sources).toBe(true);
    state = reducer(state, { type: "quoting", id: null });
    expect(state.ui.quoting).toBeNull();
    state = reducer(state, { type: "passage", passage: null });
    expect(state.ui.passage).toBeNull();
  });

  it("opens and shuts the drawer by hand", () => {
    let state = reducer(initialState(HOST), { type: "sources", open: true });
    expect(state.ui.sources).toBe(true);
    state = reducer(state, { type: "sources", open: false });
    expect(state.ui.sources).toBe(false);
  });
});

describe("the draft's two views of the words (5.8, 3.4)", () => {
  it("starts with both off", () => {
    const { ui } = initialState(HOST);
    expect(ui.showChanges).toBe(false);
    expect(ui.showAdded).toBe(false);
  });

  it("turns each on and off by itself", () => {
    let state = reducer(initialState(HOST), { type: "show", what: "changes", on: true });
    expect([state.ui.showChanges, state.ui.showAdded]).toEqual([true, false]);
    state = reducer(state, { type: "show", what: "added", on: true });
    expect([state.ui.showChanges, state.ui.showAdded]).toEqual([true, true]);
    state = reducer(state, { type: "show", what: "changes", on: false });
    expect([state.ui.showChanges, state.ui.showAdded]).toEqual([false, true]);
  });

  it("keeps them on through the next board, which is the writer's choice and not the server's", () => {
    let state = reducer(initialState(HOST), { type: "show", what: "changes", on: true });
    state = reducer(state, { type: "board", view: view(2) });
    expect(state.ui.showChanges).toBe(true);
  });
});

describe("the three modes (8.3)", () => {
  const SAVED = { mode: "document" as const, mapPositions: { pt_1: { x: 10, y: 20 } } };

  it("starts on the board, with nothing moved on the map", () => {
    const { ui } = initialState(HOST);
    expect(ui.mode).toBe("board");
    expect(ui.mapPositions).toEqual({});
  });

  it("starts on the saved mode and the saved positions", () => {
    const { ui } = initialState(HOST, SAVED);
    expect(ui.mode).toBe("document");
    expect(ui.mapPositions).toEqual({ pt_1: { x: 10, y: 20 } });
  });

  it("an open result with a mode overrides the saved mode", () => {
    let state = initialState(HOST, SAVED);
    state = reducer(state, { type: "summary", summary: { ...summary(1), mode: "map" } });
    expect(state.ui.mode).toBe("map");
  });

  it("any other result, which carries no mode, leaves the mode alone", () => {
    let state = reducer(initialState(HOST, SAVED), { type: "summary", summary: { ...summary(1), mode: null } });
    expect(state.ui.mode).toBe("document");
    state = reducer(state, { type: "summary", summary: summary(2) });
    expect(state.ui.mode).toBe("document");
    state = reducer(state, { type: "board", view: view(3) });
    expect(state.ui.mode).toBe("document");
  });

  it("a picked source stays picked when the view comes back, and a node that left does not", () => {
    const withGraph = (version: number, ids: string[]) =>
      ({
        ...view(version),
        graph: { nodes: ids.map((id) => ({ id })), sources: [{ id: "src_1" }], edges: [] },
      }) as unknown as BoardView;
    let state = reducer(initialState(HOST), { type: "board", view: withGraph(1, ["pt_1", "gap_1"]) });
    state = reducer(state, { type: "node", id: "src_1" });
    state = reducer(state, { type: "board", view: withGraph(2, ["pt_1"]) });
    expect(state.ui.node).toBe("src_1");
    state = reducer(state, { type: "node", id: "gap_1" });
    state = reducer(state, { type: "board", view: withGraph(3, ["pt_1"]) });
    expect(state.ui.node).toBeNull();
  });

  it("a mode switch keeps the selected node, the selected sentence, a pending edit and the trace", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(1) });
    state = reducer(state, { type: "node", id: "pt_2" });
    state = reducer(state, { type: "pending", edit: { id: "ev_1", text: "A new wording" } });
    state = reducer(state, { type: "mode", mode: "map" });
    expect(state.ui.mode).toBe("map");
    expect(state.ui.node).toBe("pt_2");
    expect(state.ui.pending).toEqual([{ id: "ev_1", text: "A new wording" }]);
    state = reducer(state, { type: "select", id: "s_3" });
    state = reducer(state, { type: "mode", mode: "document" });
    expect(state.ui.mode).toBe("document");
    expect(state.ui.selected).toBe("s_3");
    state = reducer(state, { type: "mode", mode: "board" });
    expect(state.ui.selected).toBe("s_3");
  });

  it("remembers where a node was dragged, node by node", () => {
    let state = reducer(initialState(HOST), { type: "mapPosition", id: "pt_1", at: { x: 5, y: 6 } });
    state = reducer(state, { type: "mapPosition", id: "pt_2", at: { x: 7, y: 8 } });
    state = reducer(state, { type: "mapPosition", id: "pt_1", at: { x: 9, y: 9 } });
    expect(state.ui.mapPositions).toEqual({ pt_1: { x: 9, y: 9 }, pt_2: { x: 7, y: 8 } });
  });

  it("Tidy clears every position the writer set", () => {
    let state = reducer(initialState(HOST, SAVED), { type: "mapPosition", id: "pt_2", at: { x: 1, y: 2 } });
    state = reducer(state, { type: "tidy" });
    expect(state.ui.mapPositions).toEqual({});
  });

  it("a new board keeps the positions of the nodes it still has and drops the rest", () => {
    const withNodes = (ids: string[]) =>
      ({ ...view(2), graph: { nodes: ids.map((id) => ({ id })), sources: [], edges: [] } }) as unknown as BoardView;
    let state = reducer(initialState(HOST), { type: "mapPosition", id: "pt_1", at: { x: 1, y: 1 } });
    state = reducer(state, { type: "mapPosition", id: "pt_gone", at: { x: 2, y: 2 } });
    state = reducer(state, { type: "board", view: withNodes(["pt_1"]) });
    expect(state.ui.mapPositions).toEqual({ pt_1: { x: 1, y: 1 } });
  });
});

describe("the history panel (8.4)", () => {
  const entries = [
    { seq: 3, at: "t3", cause: "draft", channel: "server", summary: "Paragraph 2 of 5 rewritten.", label: null, graph_version: 2, words: 81, restored_from: null },
    { seq: 2, at: "t2", cause: "change", channel: "board", summary: "1 detail edited.", label: null, graph_version: 2, words: 83, restored_from: null },
    { seq: 1, at: "t1", cause: "create", channel: "model", summary: "Created with 3 points.", label: null, graph_version: 1, words: 83, restored_from: null },
  ];
  const read = { session_id: "s1", current_seq: 3, entries, compare: null };
  const compare = {
    from_seq: 1, to_seq: 3, nodes: [], edges_added: [], edges_removed: [], style: [], paragraphs: [],
    words: [83, 81] as [number, number], summary: "1 paragraph rewritten.",
  };

  it("is closed to begin with, and opens empty until the server's list arrives", () => {
    let state = initialState(HOST);
    expect(state.ui.history).toBeNull();
    state = reducer(state, { type: "history", open: true });
    expect(state.ui.history).toEqual({ read: null, selected: null, compare: null, ask: null });
    state = reducer(state, { type: "history", open: false });
    expect(state.ui.history).toBeNull();
  });

  it("a list that arrives is kept, and ignored if the panel was closed meanwhile", () => {
    const open = reducer(initialState(HOST), { type: "history", open: true });
    expect(reducer(open, { type: "historyRead", read }).ui.history?.read).toEqual(read);
    const closed = reducer(initialState(HOST), { type: "historyRead", read });
    expect(closed.ui.history).toBeNull();
  });

  it("selecting a version drops the comparison and any question asked about the one before", () => {
    let state = reducer(initialState(HOST), { type: "history", open: true });
    state = reducer(state, { type: "historyRead", read: { ...read, compare } });
    state = reducer(state, { type: "historySelect", seq: 1 });
    state = reducer(state, { type: "historyAsk", ask: "restore" });
    expect(state.ui.history).toMatchObject({ selected: 1, compare: null, ask: "restore" });
    state = reducer(state, { type: "historySelect", seq: 2 });
    expect(state.ui.history).toMatchObject({ selected: 2, compare: null, ask: null });
  });

  it("a list with a comparison shows it and keeps the selection; one without clears the comparison", () => {
    let state = reducer(initialState(HOST), { type: "history", open: true });
    state = reducer(state, { type: "historySelect", seq: 1 });
    state = reducer(state, { type: "historyRead", read: { ...read, compare } });
    expect(state.ui.history).toMatchObject({ selected: 1, compare });
    state = reducer(state, { type: "historyRead", read });
    expect(state.ui.history).toMatchObject({ selected: 1, compare: null });
  });

  it("drops a selection the new list no longer has", () => {
    let state = reducer(initialState(HOST), { type: "history", open: true });
    state = reducer(state, { type: "historySelect", seq: 9 });
    state = reducer(state, { type: "historyRead", read });
    expect(state.ui.history?.selected).toBeNull();
  });

  it("naming a version keeps what the writer is looking at, and ends the question", () => {
    let state = reducer(initialState(HOST), { type: "history", open: true });
    state = reducer(state, { type: "historyRead", read: { ...read, compare } });
    state = reducer(state, { type: "historySelect", seq: 1 });
    state = reducer(state, { type: "historyRead", read: { ...read, compare } });
    state = reducer(state, { type: "historyAsk", ask: "name" });
    const named = { ...read, entries: entries.map((e) => (e.seq === 1 ? { ...e, label: "Sent to Dana" } : e)) };
    state = reducer(state, { type: "historyNamed", read: named });
    expect(state.ui.history).toMatchObject({ read: named, selected: 1, compare, ask: null });
  });

  it("opening it puts away the sources drawer, and opening the drawer or a node puts it away", () => {
    let state = reducer(initialState(HOST), { type: "sources", open: true });
    state = reducer(state, { type: "history", open: true });
    expect(state.ui.sources).toBe(false);
    expect(state.ui.history).not.toBeNull();
    expect(reducer(state, { type: "sources", open: true }).ui.history).toBeNull();
    expect(reducer(state, { type: "node", id: "pt_1" }).ui.history).toBeNull();
    expect(reducer(state, { type: "select", id: "s_1" }).ui.history).toBeNull();
    expect(reducer(state, { type: "quoting", id: "pt_1" }).ui.history).toBeNull();
    // Letting go of a selection is not asking for the drawer.
    expect(reducer(state, { type: "node", id: null }).ui.history).not.toBeNull();
    expect(reducer(state, { type: "sources", open: false }).ui.history).not.toBeNull();
  });
});

describe("when the board may be redrawn from elsewhere (4.6)", () => {
  it("is idle with nothing on its way, nothing unsent and no draft being written", () => {
    let state = reducer(initialState(HOST), { type: "board", view: view(3) });
    expect(isIdle(state)).toBe(true);
    expect(isIdle(reducer(state, { type: "pending", edit: { id: "A1", text: "New" } }))).toBe(false);
    expect(isIdle(reducer(state, { type: "busy", id: "A1" }))).toBe(false);
    expect(isIdle(reducer(state, { type: "writing" }))).toBe(false);
    state = reducer(state, {
      type: "failed",
      error: { code: "text_too_long", message: "too long", at: "A1" },
      unsent: { id: "A1", text: "Words the writer typed" },
    });
    expect(isIdle(state)).toBe(false);
  });
});
