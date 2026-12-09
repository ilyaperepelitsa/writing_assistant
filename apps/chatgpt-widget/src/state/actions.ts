import type {
  BoardMode,
  BoardView,
  Change,
  DocRole,
  DraftResult,
  DraftWithSources,
  GraphSummary,
  HistoryRead,
  NodeStyle,
} from "@writing-assistant/contracts";
import type { Bridge } from "../bridge/types";
import { askForSupport, editedOnBoard, NOTICES, restoredNotice } from "../copy";
import { asBridgeError } from "../lib/codes";
import type { Action, MapPosition, Passage, PendingEdit } from "./reducer";
import { sentencesForNode, updateNotice } from "./selectors";
import { type DocumentStyle, roleChange } from "./styling";

/** How many versions the History panel asks for: the newest thirty (8.4). */
const HISTORY_LIMIT = 30;

export type Dispatch = (action: Action) => void;

/** Where "add support" for a point keeps its busy state, its errors and its unsent words. */
export const supportKey = (pointId: string) => `support:${pointId}`;

/** Where the Style sheet keeps its busy state and its errors. */
export const STYLE_SHEET = "style-sheet";

/** The same for "add a point" under a requirement nothing answers yet. */
export const answerKey = (requirementId: string) => `answer:${requirementId}`;

// Each action does one thing against the server and says what happened through the reducer.
// Components call these and never see a tool name.
export function createActions(
  bridge: Bridge,
  dispatch: Dispatch,
  getSummary: () => GraphSummary | null,
  getView: () => BoardView | null = () => null,
) {
  async function run(task: (summary: GraphSummary) => Promise<void>): Promise<void> {
    const summary = getSummary();
    if (!summary) return;
    try {
      await task(summary);
    } catch (thrown) {
      const error = asBridgeError(thrown);
      if (error.code === "version_conflict") {
        // Somebody else moved the graph on: show the latest before saying so.
        try {
          const latest = await bridge.callTool<GraphSummary>("open_writing_graph", {
            session_id: summary.session_id,
          });
          dispatch({ type: "summary", summary: latest });
        } catch {
          // The failure below is the one worth showing.
        }
      }
      dispatch({ type: "failed", error: { code: error.code, message: error.message } });
    }
  }

  /** The writer changed the graph here: say so to the model. The host may have nowhere to put it, and nothing waits on it. */
  function told(view: BoardView): void {
    void bridge.tellModel(editedOnBoard(view.version));
  }

  // Every change to the graph goes through here: send one change set at the version of the view
  // the writer is looking at, and let the view that comes back replace what is on the screen.
  async function send(
    view: BoardView,
    changes: Change[],
    at: string,
    unsent?: PendingEdit,
  ): Promise<BoardView | null> {
    try {
      const next = await bridge.callTool<BoardView>("board_edit", {
        session_id: view.session_id,
        expected_version: view.version,
        changes,
      });
      dispatch({ type: "board", view: next });
      told(next);
      return next;
    } catch (thrown) {
      const error = asBridgeError(thrown);
      if (error.code === "version_conflict") {
        // Somebody else moved the graph on: show the latest, then say so.
        try {
          const latest = await bridge.callTool<BoardView>("board_load", {
            session_id: view.session_id,
          });
          dispatch({ type: "board", view: latest });
        } catch {
          // The failure below is the one worth showing.
        }
      }
      dispatch({
        type: "failed",
        error: { code: error.code, message: error.message, at },
        ...(unsent ? { unsent } : {}),
      });
      return null;
    }
  }

  // A stepper is pressed faster than the server answers. One style change goes at a time, each at
  // the version the last one made; presses made meanwhile are folded into the latest for their node.
  const styleQueue = new Map<string, { change: Change; at: string }>();
  // The last style pressed for a node, from the press until the view that holds it has come back: a
  // panel opened in between starts from this, not from the view, which still shows the one before.
  const styleOnItsWay = new Map<string, NodeStyle>();
  let styling = false;
  async function sendStyles() {
    if (styling) return;
    styling = true;
    try {
      let view = getView();
      for (let next = styleQueue.entries().next(); !next.done; next = styleQueue.entries().next()) {
        const [key, { change, at }] = next.value;
        styleQueue.delete(key);
        if (view) view = (await send(view, [change], at)) ?? getView();
        if (!styleQueue.has(key)) styleOnItsWay.delete(key);
        if (!view) break;
      }
    } finally {
      styling = false;
    }
  }

  /** Words the writer typed: trimmed, and never empty. Says so itself when they are. */
  function words(raw: string, at: string): string | null {
    const text = raw.trim();
    if (text !== "") return text;
    dispatch({
      type: "failed",
      error: { code: "empty_text", message: "A point needs words.", at },
      unsent: { id: at, text: raw },
    });
    return null;
  }

  /** A change that waits for the server: the node shows it is busy until the view comes back. */
  async function busy(changes: Change[], at: string, unsent?: PendingEdit): Promise<BoardView | null> {
    const view = getView();
    if (!view) return null;
    dispatch({ type: "busy", id: at });
    return send(view, changes, at, unsent);
  }

  const readHistory = (sessionId: string, extra: { compare_from?: number } = {}) =>
    bridge.callTool<HistoryRead>("get_writing_graph_history", {
      session_id: sessionId,
      ...extra,
      limit: HISTORY_LIMIT,
    });

  return {
    loadBoard: async () => {
      const summary = getSummary();
      if (!summary) return;
      try {
        const view = await bridge.callTool<BoardView>("board_load", {
          session_id: summary.session_id,
        });
        dispatch({ type: "board", view });
      } catch (thrown) {
        const error = asBridgeError(thrown);
        dispatch({ type: "failed", error: { code: error.code, message: error.message } });
      }
    },

    /**
     * Look whether the graph or its draft moved on elsewhere, and show the latest if it did (4.6). Only when
     * `idle` still says yes once the board is back, and only when no newer board arrived meanwhile, so it never
     * lands on the writer's own edit. A failed look stays quiet: the next one tries again. True when it redrew.
     */
    refresh: async (idle: () => boolean): Promise<boolean> => {
      const before = getView();
      if (!before) return false;
      try {
        const view = await bridge.callTool<BoardView>("board_load", { session_id: before.session_id });
        const same =
          view.version === before.version && (view.draft?.revision_id ?? null) === (before.draft?.revision_id ?? null);
        if (same || getView() !== before || !idle()) return false;
        dispatch({ type: "board", view });
        dispatch({ type: "notice", text: NOTICES.refreshed });
        return true;
      } catch {
        return false;
      }
    },

    /** Reword a node. The new words show at once; the server's view replaces them. */
    edit: async (id: string, raw: string) => {
      const view = getView();
      if (!view) return;
      const text = words(raw, id);
      if (text === null) return;
      if (text === view.graph.nodes.find((node) => node.id === id)?.text) return;
      dispatch({ type: "pending", edit: { id, text } });
      await send(view, [{ op: "edit", id, text }], id, { id, text });
    },

    fillGap: async (id: string, raw: string) => {
      const text = words(raw, id);
      if (text !== null) await busy([{ op: "fill_gap", id, text }], id, { id, text });
    },

    confirm: (id: string) => busy([{ op: "confirm", id }], id),

    remove: (id: string) => busy([{ op: "remove", id, children: "detach" }], id),

    move: (change: Extract<Change, { op: "move" }>) => busy([change], change.id),

    /** What a node becomes: the role it already follows by default goes as "auto". */
    setRole: async (id: string, role: DocRole) => {
      const view = getView();
      if (view) await busy([roleChange(view, id, role)], id);
    },

    /** A node's length and style. The server replaces it, so the whole of it goes. */
    setNodeStyle: (id: string, style: NodeStyle) => {
      styleOnItsWay.set(id, style);
      styleQueue.set(id, { change: { op: "set_style", id, style }, at: id });
      return sendStyles();
    },

    /** The style pressed for a node that the view does not show yet, if there is one. */
    pendingStyle: (id: string): NodeStyle | undefined => styleOnItsWay.get(id),

    /** The document's style: only what changed goes, and every paragraph is out of date after. True once it is in. */
    setDocStyle: async (changed: Partial<DocumentStyle>): Promise<boolean> => {
      if (Object.keys(changed).length === 0) return true;
      return (await busy([{ op: "set_style", style: changed }], STYLE_SHEET)) !== null;
    },

    /** A new point under the main point; with a requirement, one that answers it. */
    addPoint: async (raw: string, requirementId?: string) => {
      const main = getView()?.graph.nodes.find((node) => node.kind === "main_point");
      const at = requirementId === undefined ? "add-point" : answerKey(requirementId);
      const text = words(raw, at);
      if (main && text !== null) {
        const change: Extract<Change, { op: "add_point" }> =
          requirementId === undefined
            ? { op: "add_point", text, parent: main.id }
            : { op: "add_point", text, parent: main.id, addresses: [requirementId] };
        await busy([change], at, { id: at, text });
      }
    },

    /** The key is not the point's id: the point's own text editor must not pick this text up. */
    addSupport: async (pointId: string, raw: string) => {
      const at = supportKey(pointId);
      const text = words(raw, at);
      if (text !== null) {
        await busy([{ op: "add_evidence", text, supports: [pointId] }], at, { id: at, text });
      }
    },

    /**
     * Hand the finding of support to the model: a follow-up message as the writer (4.6). A host that will not
     * post it gets the request on the clipboard instead, to paste into the conversation.
     */
    askToFindSupport: async (pointId: string) => {
      const point = getView()?.graph.nodes.find((n) => n.id === pointId);
      if (!point) return;
      const request = askForSupport(point.text);
      if ((await bridge.say(request)) === "sent") {
        dispatch({ type: "notice", text: NOTICES.askedChatGpt });
      } else if (await bridge.copy(request)) {
        dispatch({ type: "notice", text: NOTICES.askedByPaste });
      } else {
        dispatch({ type: "failed", error: { code: "copy_failed", message: "Copy was refused." } });
      }
    },

    /**
     * Back a point with words from a source: the evidence reads as the passage, and the quote carries
     * the words round it so the server can find the same place again. The passage is spent once the
     * server has it; a refused one stays, so it can be tried again (5.7).
     */
    addQuote: async (pointId: string, passage: Passage): Promise<BoardView | null> => {
      const { exact, prefix, suffix } = passage.quote;
      const next = await busy(
        [
          {
            op: "add_evidence",
            text: exact,
            supports: [pointId],
            quote: { source: passage.sourceId, exact, prefix, suffix },
          },
        ],
        supportKey(pointId),
      );
      if (next) {
        dispatch({ type: "passage", passage: null });
        dispatch({ type: "quoting", id: null });
      }
      return next;
    },

    /**
     * Drag one node's end to another's on the map. Support goes to a point and a point to a
     * requirement, whichever way it was dragged; every other pair is refused here, not by the server.
     */
    connect: async (from: string, to: string): Promise<BoardView | null> => {
      const view = getView();
      if (!view) return null;
      const kinds = new Map(view.graph.nodes.map((n) => [n.id, n.kind]));
      const ends = (kind: string, other: string) => {
        const a = kinds.get(from);
        const b = kinds.get(to);
        if (from === to) return null;
        if (a === kind && b === other) return [from, to] as const;
        if (a === other && b === kind) return [to, from] as const;
        return null;
      };
      const supports = ends("evidence", "point");
      const addresses = supports ? null : ends("point", "requirement");
      const found = supports ?? addresses;
      if (!found) {
        dispatch({ type: "notice", text: NOTICES.cannotConnect });
        return null;
      }
      const [source, target] = found;
      const relation = supports ? "supports" : "addresses";
      if (view.graph.edges.some((e) => e.source === source && e.target === target && e.relation === relation)) {
        dispatch({ type: "notice", text: NOTICES.connectedAlready });
        return null;
      }
      return busy([{ op: "connect", source, target, relation }], source);
    },

    /** Let go of a link on the map. Only support and answers can be let go; the rest are the graph's shape. */
    disconnect: async (edgeId: string): Promise<BoardView | null> => {
      const view = getView();
      const edge = view?.graph.edges.find((e) => e.id === edgeId);
      if (!edge || (edge.relation !== "supports" && edge.relation !== "addresses")) {
        dispatch({ type: "notice", text: NOTICES.cannotDisconnect });
        return null;
      }
      return busy(
        [{ op: "disconnect", source: edge.source, target: edge.target, relation: edge.relation }],
        edge.source,
      );
    },

    /** The map's pick: any node, written into the draft or not (a missing detail, a source, a requirement). */
    pickNode: (id: string | null) => dispatch({ type: "node", id }),
    setMode: (mode: BoardMode) => dispatch({ type: "mode", mode }),
    /** Where a node was dragged: kept on screen and in the host's view state, never sent to the server. */
    moveNode: (id: string, at: MapPosition) => dispatch({ type: "mapPosition", id, at }),
    tidy: () => dispatch({ type: "tidy" }),

    selectPassage: (passage: Passage | null) => dispatch({ type: "passage", passage }),
    quoteFor: (id: string | null) => dispatch({ type: "quoting", id }),

    openEditor: () =>
      run(async () => {
        const displayMode = await bridge.setDisplayMode("fullscreen");
        dispatch({ type: "host", change: { displayMode } });
      }),

    /**
     * Write the draft, then take the board it made: the view carries the paragraphs, the links and
     * the status the pane draws. `update.changed` is kept for the tint and the toast.
     */
    updateDraft: async () => {
      const summary = getSummary();
      if (!summary) return;
      dispatch({ type: "writing" });
      try {
        const result = await bridge.callTool<DraftResult>("update_draft", {
          session_id: summary.session_id,
          expected_version: getView()?.version ?? summary.version,
        });
        const view = await bridge.callTool<BoardView>("board_load", {
          session_id: summary.session_id,
        });
        dispatch({ type: "board", view });
        told(view);
        dispatch({
          type: "updated",
          changed: result.update.changed,
          notice: updateNotice(result.update, view),
        });
      } catch (thrown) {
        const error = asBridgeError(thrown);
        if (error.code === "version_conflict") {
          // Somebody else moved the graph on: show the latest, then say so.
          try {
            const latest = await bridge.callTool<BoardView>("board_load", {
              session_id: summary.session_id,
            });
            dispatch({ type: "board", view: latest });
          } catch {
            // The failure below is the one worth showing.
          }
        }
        dispatch({ type: "failed", error: { code: error.code, message: error.message } });
      }
    },

    /** The History panel opens at once and fills when the list comes. */
    openHistory: async () => {
      dispatch({ type: "history", open: true });
      await run(async (summary) => {
        dispatch({ type: "historyRead", read: await readHistory(summary.session_id) });
      });
    },
    /** Reload the list while the panel is open: a change was made, so there is a newer version. */
    reloadHistory: (compareFrom?: number) =>
      run(async (summary) => {
        const extra = compareFrom === undefined ? {} : { compare_from: compareFrom };
        dispatch({ type: "historyRead", read: await readHistory(summary.session_id, extra) });
      }),
    closeHistory: () => dispatch({ type: "history", open: false }),
    selectVersion: (seq: number | null) => dispatch({ type: "historySelect", seq }),
    askHistory: (ask: "restore" | "name" | null) => dispatch({ type: "historyAsk", ask }),

    /** What differs between a version and the current one: the server works it out. */
    compareVersion: (seq: number) =>
      run(async (summary) => {
        dispatch({ type: "historyRead", read: await readHistory(summary.session_id, { compare_from: seq }) });
      }),

    /**
     * Make an old version current again. The restore is a new version: reload the board it made, then the
     * list, whose newest number is the one the restore took.
     */
    restoreVersion: async (seq: number) => {
      const summary = getSummary();
      if (!summary) return;
      try {
        await bridge.callTool<DraftResult>("restore_writing_graph", {
          session_id: summary.session_id,
          expected_version: getView()?.version ?? summary.version,
          seq,
        });
        const view = await bridge.callTool<BoardView>("board_load", { session_id: summary.session_id });
        const read = await readHistory(summary.session_id);
        dispatch({ type: "board", view });
        told(view);
        dispatch({ type: "historySelect", seq: null });
        dispatch({ type: "historyRead", read });
        dispatch({ type: "notice", text: restoredNotice(seq, read.current_seq) });
      } catch (thrown) {
        const error = asBridgeError(thrown);
        if (error.code === "version_conflict") {
          // Somebody else moved the graph on: show the latest, then say so.
          try {
            const latest = await bridge.callTool<BoardView>("board_load", { session_id: summary.session_id });
            dispatch({ type: "board", view: latest });
          } catch {
            // The failure below is the one worth showing.
          }
        }
        dispatch({ type: "failed", error: { code: error.code, message: error.message } });
      }
    },

    /** Give a version a name; an empty one takes the name away. */
    nameVersion: (seq: number, raw: string) =>
      run(async (summary) => {
        const label = raw.trim();
        const read = await bridge.callTool<HistoryRead>("name_writing_graph_version", {
          session_id: summary.session_id,
          seq,
          label,
        });
        dispatch({ type: "historyNamed", read });
        dispatch({ type: "notice", text: label === "" ? NOTICES.nameRemoved : NOTICES.named });
      }),

    select: (id: string | null) => dispatch({ type: "select", id }),
    /** Trace from a point or a piece of support to its sentences; false when the draft does not say it yet. */
    traceNode: (id: string): boolean => {
      const view = getView();
      if (!view || sentencesForNode(view, id).length === 0) return false;
      dispatch({ type: "node", id });
      return true;
    },

    /** Click a requirement of the posting: the points that answer it are tinted. Click again to let go. */
    selectRequirement: (id: string | null) => dispatch({ type: "requirement", id }),

    showSources: (open: boolean) => dispatch({ type: "sources", open }),

    /** The draft's two optional marks: the words the last update replaced, and the words the writer added. */
    show: (what: "changes" | "added", on: boolean) => dispatch({ type: "show", what, on }),

    copyDraft: () =>
      run(async (summary) => {
        const view = await bridge.callTool<BoardView>("board_load", {
          session_id: summary.session_id,
        });
        if (await bridge.copy(view.draft?.text ?? "")) {
          dispatch({ type: "notice", text: NOTICES.draftCopied });
        } else {
          dispatch({ type: "failed", error: { code: "copy_failed", message: "Copy was refused." } });
        }
      }),

    /** The draft with a number after each sentence that rests on a quote, and the quotes listed at the end (8.5). */
    copyWithSources: () =>
      run(async (summary) => {
        const read = await bridge.callTool<DraftWithSources>("get_writing_graph", {
          session_id: summary.session_id,
          include: ["draft_with_sources"],
        });
        if (read.draft_with_sources === null) {
          dispatch({ type: "notice", text: NOTICES.noDraftToCopy });
        } else if (await bridge.copy(read.draft_with_sources)) {
          dispatch({ type: "notice", text: NOTICES.sourcesCopied });
        } else {
          dispatch({ type: "failed", error: { code: "copy_failed", message: "Copy was refused." } });
        }
      }),
  };
}

export type Actions = ReturnType<typeof createActions>;
