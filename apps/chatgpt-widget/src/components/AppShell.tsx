import type { BoardView } from "@writing-assistant/contracts";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { LOADING } from "../copy";
import type { Actions } from "../state/actions";
import type { State } from "../state/reducer";
import { spine } from "../state/selectors";
import { BoardContext } from "./BoardContext";
import { DraftPane } from "./DraftPane";
import { ErrorBanner } from "./ErrorBanner";
import { Spine } from "./Spine";
import { Toast } from "./Toast";
import { TopBar } from "./TopBar";

type Props = {
  view: BoardView | null;
  state: State;
  actions: Actions;
  dispatch: (pane: State["ui"]["pane"]) => void;
};

// The full-screen editor: a top bar, the structure on the left, the draft on the right. The
// layout is CSS alone (container queries on the root); nothing here measures anything.
export function AppShell({ view, state, actions, dispatch }: Props) {
  const { ui, summary } = state;
  const focusId = useRef<string | null>(null);
  const remember = useCallback((id: string) => {
    focusId.current = id;
  }, []);

  // The view the server sends back replaces what is on screen. Put focus back on the node the
  // writer was working in, found by its id (5.11).
  useLayoutEffect(() => {
    const id = focusId.current;
    if (!id) return;
    const target = document.querySelector<HTMLElement>(`[data-wg-focus="${CSS.escape(id)}"]`);
    if (target) {
      target.focus();
      focusId.current = null;
    }
  }, [view]);

  const rows = useMemo(() => (view ? spine(view, ui.pending) : null), [view, ui.pending]);
  const context = useMemo(() => ({ actions, ui, remember }), [actions, ui, remember]);

  return (
    <div className="wg-shell" data-pane={ui.pane}>
      {summary && <TopBar summary={summary} pane={ui.pane} onPane={dispatch} />}
      <ErrorBanner error={ui.error} onRetry={() => void actions.loadBoard()} />
      {view && rows ? (
        <BoardContext.Provider value={context}>
          <div className="wg-panes">
            <div className="wg-pane wg-pane-board">
              <Spine rows={rows} />
            </div>
            <div className="wg-pane wg-pane-draft">
              <DraftPane view={view} />
            </div>
          </div>
        </BoardContext.Provider>
      ) : (
        <p className="wg-empty" role="status">
          {LOADING}
        </p>
      )}
      <Toast ui={ui} />
    </div>
  );
}
