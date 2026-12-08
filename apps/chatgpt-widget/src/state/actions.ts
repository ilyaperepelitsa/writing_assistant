import type { BoardView, Change, DraftResult, GraphSummary } from "@writing-assistant/contracts";
import type { Bridge } from "../bridge/types";
import { NOTICES } from "../copy";
import { asBridgeError } from "../lib/codes";
import type { Action, PendingEdit } from "./reducer";
import { updateNotice } from "./selectors";

export type Dispatch = (action: Action) => void;

/** Where "add support" for a point keeps its busy state, its errors and its unsent words. */
export const supportKey = (pointId: string) => `support:${pointId}`;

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

  // Every change to the graph goes through here: send one change set at the version of the view
  // the writer is looking at, and let the view that comes back replace what is on the screen.
  async function send(view: BoardView, changes: Change[], at: string, unsent?: PendingEdit) {
    try {
      const next = await bridge.callTool<BoardView>("board_edit", {
        session_id: view.session_id,
        expected_version: view.version,
        changes,
      });
      dispatch({ type: "board", view: next });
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
  async function busy(changes: Change[], at: string, unsent?: PendingEdit) {
    const view = getView();
    if (!view) return;
    dispatch({ type: "busy", id: at });
    await send(view, changes, at, unsent);
  }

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

    select: (id: string | null) => dispatch({ type: "select", id }),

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
  };
}

export type Actions = ReturnType<typeof createActions>;
