import type { BoardView } from "@writing-assistant/contracts";
import { useCallback, useLayoutEffect, useMemo, useRef } from "react";
import { LOADING } from "../copy";
import type { Actions } from "../state/actions";
import type { State } from "../state/reducer";
import { spine, trace } from "../state/selectors";
import { BoardContext } from "./BoardContext";
import { DraftPane } from "./DraftPane";
import { ErrorBanner } from "./ErrorBanner";
import { SourcesDrawer } from "./SourcesDrawer";
import { Spine } from "./Spine";
import { Toast } from "./Toast";
import { TopBar } from "./TopBar";
import { TraceLine } from "./TraceLine";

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
  const traced = useMemo(() => (view && ui.selected ? trace(view, ui.selected) : null), [view, ui.selected]);
  const drawer = ui.sources || ui.selected !== null;
  const panes = useRef<HTMLDivElement>(null);

  // A pill (or "Go to it on the board") takes the writer to the field for that missing detail.
  const goToGap = useCallback(
    (gapId: string) => {
      dispatch("structure");
      requestAnimationFrame(() => {
        const socket = document.querySelector<HTMLElement>(`[data-wg-gap="${CSS.escape(gapId)}"]`);
        socket?.scrollIntoView({ block: "center" });
        socket?.querySelector<HTMLElement>("textarea")?.focus();
      });
    },
    [dispatch],
  );

  // Escape lets go of the selected sentence, unless it was already spent on something else (a field).
  const context = useMemo(
    () => (rows ? { actions, ui, rows, remember } : null),
    [actions, ui, rows, remember],
  );
  const escape = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    if (ui.selected !== null) actions.select(null);
    else if (ui.sources) actions.showSources(false);
  };

  return (
    <div className="wg-shell" data-pane={ui.pane} onKeyDown={escape}>
      {summary && <TopBar summary={summary} ui={ui} actions={actions} onPane={dispatch} />}
      <ErrorBanner error={ui.error} onRetry={() => void actions.loadBoard()} />
      {view && rows && context ? (
        <BoardContext.Provider value={context}>
          <div className="wg-panes" ref={panes} data-drawer={drawer || undefined}>
            <div className="wg-pane wg-pane-board">
              <Spine rows={rows} />
            </div>
            {drawer && (
              <SourcesDrawer
                view={view}
                traced={traced}
                onClose={() => {
                  actions.select(null);
                  actions.showSources(false);
                }}
                onGo={goToGap}
              />
            )}
            <div className="wg-pane wg-pane-draft">
              <DraftPane view={view} onGo={goToGap} />
            </div>
            <TraceLine trace={traced} panes={panes} version={view} />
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
