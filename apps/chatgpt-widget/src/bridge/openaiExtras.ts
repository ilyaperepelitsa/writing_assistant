import type { ViewState } from "../state/reducer";
import type { Bridge } from "./types";
import { parseViewState } from "./viewState";

// What ChatGPT adds to the MCP Apps bridge (reference page, "State & data": `widgetState` is the "snapshot of
// UI state persisted between renders" and `setWidgetState(state)` "stores a new snapshot synchronously").
// Only that is used here. Theme, display mode, tool calls and messages go through the MCP Apps bridge, which
// the page says to prefer wherever the shared specification has an equivalent.
export interface OpenAiHost {
  widgetState?: unknown;
  setWidgetState?: (state: unknown) => unknown;
}

/** Where the board's view state sits inside the widget state, beside whatever else is kept there. */
export const VIEW_KEY = "writingAssistantView";

/** `window.openai` if the page runs in ChatGPT and it can keep a widget state; otherwise nothing. */
export function readOpenAi(): OpenAiHost | undefined {
  const host = (globalThis as { openai?: OpenAiHost }).openai;
  return host && typeof host.setWidgetState === "function" ? host : undefined;
}

/**
 * Keep the mode and the dragged nodes in ChatGPT's widget state, so they come back when the board is drawn
 * again. The frame's own memory stays underneath: a host that refuses the state costs only the next render.
 */
export function withOpenAiExtras(bridge: Bridge, openai: OpenAiHost | undefined): Bridge {
  if (!openai || typeof openai.setWidgetState !== "function") return bridge;
  const keep = openai.setWidgetState.bind(openai);
  return {
    ...bridge,
    loadViewState(): ViewState | null {
      const state = openai.widgetState;
      const mine =
        state && typeof state === "object" ? parseViewState((state as Record<string, unknown>)[VIEW_KEY]) : null;
      return mine ?? bridge.loadViewState();
    },
    saveViewState(view) {
      bridge.saveViewState(view);
      try {
        const state = openai.widgetState;
        const others = state && typeof state === "object" && !Array.isArray(state) ? state : {};
        keep({ ...others, [VIEW_KEY]: view });
      } catch {
        // The host refused the snapshot; the frame still holds it.
      }
    },
  };
}
