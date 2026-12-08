import type { BoardView, GraphSummary } from "@writing-assistant/contracts";

export type Theme = "light" | "dark";
export type DisplayMode = "inline" | "fullscreen" | "pip";

export type HostInfo = {
  theme: Theme;
  displayMode: DisplayMode;
  availableModes: DisplayMode[];
  locale: string;
};

export type PendingEdit = { id: string; text: string };
export type UiError = { code: string; message: string };

export type State = {
  view: BoardView | null;
  summary: GraphSummary | null;
  host: HostInfo;
  ui: {
    pending: PendingEdit[];
    error: UiError | null;
    notice: string | null;
    lastChanged: number | null;
  };
};

export type Action =
  | { type: "board"; view: BoardView }
  | { type: "summary"; summary: GraphSummary }
  | { type: "pending"; edit: PendingEdit }
  | { type: "notice"; text: string }
  | { type: "failed"; error: UiError }
  | { type: "host"; change: Partial<HostInfo> };

export function initialState(host: HostInfo): State {
  return {
    view: null,
    summary: null,
    host,
    ui: { pending: [], error: null, notice: null, lastChanged: null },
  };
}

// One reducer, no side effects. The server's BoardView is the only source of truth about the
// graph: when one arrives it replaces the view whole and every optimistic edit is dropped.
export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "board":
      return {
        ...state,
        view: action.view,
        summary: action.view.summary,
        ui: { pending: [], error: null, notice: null, lastChanged: action.view.version },
      };
    case "summary":
      return { ...state, summary: action.summary };
    case "pending": {
      const rest = state.ui.pending;
      const at = rest.findIndex((edit) => edit.id === action.edit.id);
      const pending =
        at < 0 ? [...rest, action.edit] : rest.map((edit, i) => (i === at ? action.edit : edit));
      return { ...state, ui: { ...state.ui, pending } };
    }
    case "notice":
      return { ...state, ui: { ...state.ui, error: null, notice: action.text } };
    case "failed":
      return { ...state, ui: { ...state.ui, pending: [], error: action.error, notice: null } };
    case "host":
      return { ...state, host: { ...state.host, ...action.change } };
  }
}
