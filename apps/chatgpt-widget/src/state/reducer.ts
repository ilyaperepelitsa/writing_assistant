import type { BoardView, GraphSummary } from "@writing-assistant/contracts";
import type { SelectedQuote } from "../lib/offsets";

export type Theme = "light" | "dark";
export type DisplayMode = "inline" | "fullscreen" | "pip";

export type HostInfo = {
  theme: Theme;
  displayMode: DisplayMode;
  availableModes: DisplayMode[];
  locale: string;
};

export type PendingEdit = { id: string; text: string };

/** Words selected in one source: the quote that would back a point, and the source it is from. */
export type Passage = { sourceId: string; quote: SelectedQuote };
/** `at` is the node the message belongs to, so it can be shown beside the edit. */
export type UiError = { code: string; message: string; at?: string };
export type Pane = "structure" | "draft";

export type State = {
  view: BoardView | null;
  summary: GraphSummary | null;
  host: HostInfo;
  ui: {
    /** Text edits shown at once and not yet confirmed by the server. */
    pending: PendingEdit[];
    /** Text the writer typed that the server did not take: kept so they can fix it, not retype. */
    unsent: PendingEdit[];
    /** The node a non-text change is waiting on. */
    busy: string | null;
    pane: Pane;
    error: UiError | null;
    notice: string | null;
    lastChanged: number | null;
    /** The sentence of the draft whose trace is shown. */
    selected: string | null;
    /** The point or piece of support the writer clicked on the board: its sentences are the selected ones. */
    node: string | null;
    /** The requirement of the posting the writer clicked: the points that answer it are tinted. */
    requirement: string | null;
    /** The server is writing the draft. Kept through the board that arrives meanwhile. */
    writing: boolean;
    /** The paragraphs the last update rewrote, for the tint that fades; any later board drops them. */
    changed: string[];
    /** The Sources drawer was opened by hand; a selected sentence opens it too. */
    sources: boolean;
    /** The words selected in a source, ready to back a point (5.7). */
    passage: Passage | null;
    /** The point waiting for a passage: "Quote from a source" was pressed on it with none selected. */
    quoting: string | null;
    /** "Show changes": the words the last update replaced, marked inside the draft. */
    showChanges: boolean;
    /** "Show words not in your graph": the words the writer added, underlined (3.4). */
    showAdded: boolean;
  };
};

export type Action =
  | { type: "board"; view: BoardView }
  | { type: "summary"; summary: GraphSummary }
  | { type: "pending"; edit: PendingEdit }
  | { type: "busy"; id: string }
  | { type: "pane"; pane: Pane }
  | { type: "notice"; text: string }
  | { type: "select"; id: string | null }
  | { type: "node"; id: string | null }
  | { type: "requirement"; id: string | null }
  | { type: "sources"; open: boolean }
  | { type: "passage"; passage: Passage | null }
  | { type: "quoting"; id: string | null }
  | { type: "show"; what: "changes" | "added"; on: boolean }
  | { type: "writing" }
  | { type: "updated"; changed: string[]; notice: string }
  | { type: "failed"; error: UiError; unsent?: PendingEdit }
  | { type: "host"; change: Partial<HostInfo> };

export function initialState(host: HostInfo): State {
  return {
    view: null,
    summary: null,
    host,
    ui: {
      pending: [],
      unsent: [],
      busy: null,
      pane: "structure",
      error: null,
      notice: null,
      lastChanged: null,
      selected: null,
      node: null,
      requirement: null,
      writing: false,
      changed: [],
      sources: false,
      passage: null,
      quoting: null,
      showChanges: false,
      showAdded: false,
    },
  };
}

/** Whether the graph in a view still has this requirement. */
function hasRequirement(view: BoardView, id: string): boolean {
  return view.graph?.nodes.some((node) => node.kind === "requirement" && node.id === id) ?? false;
}

/** Whether the draft in a view still has this sentence. */
function hasSentence(view: BoardView, id: string): boolean {
  return view.draft?.paragraphs.some((p) => p.sentences.some((s) => s.id === id)) ?? false;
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
        ui: {
          ...state.ui,
          pending: [],
          unsent: [],
          busy: null,
          error: null,
          notice: null,
          lastChanged: action.view.version,
          changed: [],
          selected:
            state.ui.selected !== null && hasSentence(action.view, state.ui.selected)
              ? state.ui.selected
              : null,
          node:
            state.ui.node !== null && (action.view.graph?.nodes ?? []).some((n) => n.id === state.ui.node)
              ? state.ui.node
              : null,
          requirement:
            state.ui.requirement !== null && hasRequirement(action.view, state.ui.requirement)
              ? state.ui.requirement
              : null,
        },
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
    case "busy":
      return { ...state, ui: { ...state.ui, busy: action.id } };
    case "pane":
      return { ...state, ui: { ...state.ui, pane: action.pane } };
    case "notice":
      return { ...state, ui: { ...state.ui, error: null, notice: action.text } };
    case "select":
      // A sentence and a node are two ways in to the same trace: only one is held at a time.
      return { ...state, ui: { ...state.ui, selected: action.id, node: null } };
    case "node":
      return { ...state, ui: { ...state.ui, node: action.id, selected: null } };
    case "requirement":
      return { ...state, ui: { ...state.ui, requirement: action.id } };
    case "sources":
      return { ...state, ui: { ...state.ui, sources: action.open } };
    case "passage":
      return { ...state, ui: { ...state.ui, passage: action.passage } };
    case "quoting":
      // Waiting for a passage opens the drawer, where it is chosen; giving up leaves it as it is.
      return { ...state, ui: { ...state.ui, quoting: action.id, sources: action.id !== null || state.ui.sources } };
    case "show":
      return {
        ...state,
        ui: { ...state.ui, [action.what === "changes" ? "showChanges" : "showAdded"]: action.on },
      };
    case "writing":
      return { ...state, ui: { ...state.ui, writing: true } };
    case "updated":
      return {
        ...state,
        ui: { ...state.ui, writing: false, changed: action.changed, error: null, notice: action.notice },
      };
    case "failed":
      return {
        ...state,
        ui: {
          ...state.ui,
          pending: [],
          busy: null,
          writing: false,
          unsent: action.unsent ? [action.unsent] : state.ui.unsent,
          error: action.error,
          notice: null,
        },
      };
    case "host":
      return { ...state, host: { ...state.host, ...action.change } };
  }
}
