import type { BoardView } from "@writing-assistant/contracts";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { LOADING } from "../copy";
import type { Actions } from "../state/actions";
import type { State } from "../state/reducer";
import { spine, trace } from "../state/selectors";
import { BoardContext } from "./BoardContext";
import { DocumentView } from "./DocumentView";
import { DraftPane } from "./DraftPane";
import { ErrorBanner } from "./ErrorBanner";
import { HistoryPanel } from "./HistoryPanel";
import { MapView } from "./MapView";
import { SourcesDrawer } from "./SourcesDrawer";
import { Spine } from "./Spine";
import { Toast } from "./Toast";
import { TopBar } from "./TopBar";
import { TraceLine } from "./TraceLine";
import { UnconnectedTray } from "./UnconnectedTray";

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

  // A pill (or "Go to it on the board") takes the writer to the field for that missing detail. The map has
  // no field for it, so from the map the writer is taken to the board, where it is.
  const mode = ui.mode;
  const goToGap = useCallback(
    (gapId: string) => {
      dispatch("structure");
      if (mode === "map") actions.setMode("board");
      const reach = () => {
        const socket = document.querySelector<HTMLElement>(`[data-wg-gap="${CSS.escape(gapId)}"]`);
        socket?.scrollIntoView({ block: "center" });
        socket?.querySelector<HTMLElement>("textarea")?.focus();
      };
      requestAnimationFrame(mode === "map" ? () => requestAnimationFrame(reach) : reach);
    },
    [dispatch, mode, actions],
  );

  const context = useMemo(
    () => (view && rows ? { view, actions, ui, rows, remember } : null),
    [view, actions, ui, rows, remember],
  );

  // Escape lets go of the selected sentence or node, unless it was already spent on something else (a
  // field, a menu). On the document, not the shell: a press on a row's surface leaves focus on the page.
  const latest = useRef({ ui, actions });
  latest.current = { ui, actions };
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const { ui: now, actions: act } = latest.current;
      if (now.selected !== null || now.node !== null) act.select(null);
      else if (now.quoting !== null) act.quoteFor(null);
      else if (now.sources) act.showSources(false);
      else if (now.history !== null) act.closeHistory();
    };
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, []);

  // The list of versions follows the board: when it changes under an open panel there is a newer version, and an
  // open comparison is asked for again against it.
  const version = view?.version;
  const open = ui.history !== null;
  const compared = ui.history?.compare?.from_seq;
  useEffect(() => {
    if (!open) return;
    void latest.current.actions.reloadHistory(compared);
    // Only a new version of the graph: opening, picking and comparing load the list themselves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [version]);

  return (
    // The top bar is inside the context too: the document's Style sheet reads and changes the board.
    <BoardContext.Provider value={context}>
      <div className="wg-shell" data-pane={ui.pane} data-mode={ui.mode}>
        {summary && <TopBar summary={summary} ui={ui} actions={actions} onPane={dispatch} />}
        <ErrorBanner error={ui.error} onRetry={() => void actions.loadBoard()} />
        {view && rows && context ? (
          <div
            className="wg-panes"
            id="wg-mode-panel"
            role="tabpanel"
            aria-labelledby={`wg-mode-${ui.mode}`}
            ref={panes}
            data-mode={ui.mode}
            data-drawer={drawer || undefined}
          >
            {ui.mode === "document" ? (
              <div className="wg-pane wg-pane-document">
                <DocumentView onGo={goToGap} />
              </div>
            ) : (
              <div className="wg-pane wg-pane-board">
                {ui.mode === "map" ? (
                  <MapView />
                ) : (
                  <>
                    <Spine rows={rows} />
                    <UnconnectedTray />
                  </>
                )}
              </div>
            )}
            {drawer && (
              <SourcesDrawer
                view={view}
                traced={traced}
                onClose={() => {
                  actions.select(null);
                  actions.quoteFor(null);
                  actions.selectPassage(null);
                  actions.showSources(false);
                }}
                onGo={goToGap}
              />
            )}
            {ui.history !== null && <HistoryPanel />}
            {ui.mode !== "document" && (
              <div className="wg-pane wg-pane-draft">
                <DraftPane view={view} onGo={goToGap} />
              </div>
            )}
            {ui.mode !== "document" && <TraceLine trace={traced} panes={panes} version={view} />}
          </div>
        ) : (
          <p className="wg-empty" role="status">
            {LOADING}
          </p>
        )}
        <Toast ui={ui} />
      </div>
    </BoardContext.Provider>
  );
}
