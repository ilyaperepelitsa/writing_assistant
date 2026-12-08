import type { BoardView, DraftResult, GraphSummary } from "@writing-assistant/contracts";
import type { Bridge } from "../bridge/types";
import { NOTICES } from "../copy";
import { asBridgeError } from "../lib/codes";
import type { Action } from "./reducer";

export type Dispatch = (action: Action) => void;

// Each action does one thing against the server and says what happened through the reducer.
// Components call these and never see a tool name.
export function createActions(
  bridge: Bridge,
  dispatch: Dispatch,
  getSummary: () => GraphSummary | null,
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

  return {
    openEditor: () =>
      run(async () => {
        const displayMode = await bridge.setDisplayMode("fullscreen");
        dispatch({ type: "host", change: { displayMode } });
      }),

    updateDraft: () =>
      run(async (summary) => {
        const result = await bridge.callTool<DraftResult>("update_draft", {
          session_id: summary.session_id,
          expected_version: summary.version,
        });
        dispatch({ type: "summary", summary: result.summary });
        dispatch({ type: "notice", text: NOTICES.draftUpdated });
      }),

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
