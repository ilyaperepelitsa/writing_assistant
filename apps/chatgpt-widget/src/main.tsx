import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./tokens.css";
import "./board.css";
import "./draft.css";
import "./viz.css";
import "./map.css";
import "./document.css";
import "./history.css";
import { chooseBridge, type Bridge } from "./bridge";
import { AppShell } from "./components/AppShell";
import { InlineCard } from "./components/InlineCard";
import { errorText } from "./lib/codes";
import { needsFallback, readTokenColours } from "./lib/safe";
import { LOADING, NO_STATE } from "./copy";
import { announce, listenForNews, watchForChanges } from "./lib/freshness";
import { createActions } from "./state/actions";
import { initialState, isIdle, reducer, type HostInfo } from "./state/reducer";

/** The writer is typing in this frame: a field here has the focus and the frame has it too. */
function typingHere(): boolean {
  const active = document.activeElement;
  if (!document.hasFocus() || !(active instanceof HTMLElement)) return false;
  return active.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName);
}

const WAITING: HostInfo = {
  theme: "light",
  displayMode: "inline",
  availableModes: ["inline"],
  locale: "en",
};

function App({ bridge }: { bridge: Bridge }) {
  // The mode and where the writer dragged the map's nodes come back from the host's own storage (8.3).
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(WAITING, bridge.loadViewState()));
  const [ready, setReady] = useState(false);
  const latest = useRef(state);
  latest.current = state;
  const actions = useMemo(
    () =>
      createActions(
        bridge,
        dispatch,
        () => latest.current.summary,
        () => latest.current.view,
      ),
    [bridge],
  );

  // Only what is not the server's to know is kept: the mode and the dragged positions.
  useEffect(() => {
    bridge.saveViewState({ mode: state.ui.mode, mapPositions: state.ui.mapPositions });
  }, [bridge, state.ui.mode, state.ui.mapPositions]);

  // Handlers go in before the host is told we are ready, so no tool result is missed. When the host takes the
  // frame down, what it keeps of the board is handed over one last time.
  useEffect(() => {
    bridge.onTeardown(() =>
      bridge.saveViewState({ mode: latest.current.ui.mode, mapPositions: latest.current.ui.mapPositions }),
    );
    bridge.onToolResult(
      (summary) => {
        dispatch({ type: "summary", summary });
        announce(summary);
      },
      (error) => dispatch({ type: "failed", error: { code: error.code, message: error.message } }),
    );
    bridge.onHostChange((change) => dispatch({ type: "host", change }));
    bridge.ready().then(
      (host) => {
        dispatch({ type: "host", change: host });
        setReady(true);
      },
      (error: Error) => {
        dispatch({ type: "failed", error: { code: "network", message: error.message } });
        setReady(true);
      },
    );
  }, [bridge]);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = state.host.theme;
    root.dataset.display = state.host.displayMode;
    // If the host's colours would leave the text or a thread colour under 4.5:1, use ours. Read
    // with our own colours off, so the answer is about the host's.
    delete root.dataset.wgSafe;
    const colours = readTokenColours(root);
    if (colours && needsFallback(colours)) root.dataset.wgSafe = "";
  }, [state.host.theme, state.host.displayMode]);

  // The full-screen editor draws from the board, not the summary: fetch it when it is missing
  // or behind. Keyed on the versions, so a failed load is shown once and not retried in a loop.
  const fullscreen = state.host.displayMode === "fullscreen";
  const summaryVersion = state.summary?.version;
  const viewVersion = state.view?.version;
  useEffect(() => {
    if (fullscreen && summaryVersion !== undefined && summaryVersion !== viewVersion) {
      void actions.loadBoard();
    }
  }, [fullscreen, summaryVersion, viewVersion, actions]);

  // An open editor keeps up with changes made in the chat or on another board (4.6): a card that opens tells
  // it at once, and it looks again itself on focus, on coming back into view and on a slow timer. It redraws
  // only while the writer has nothing on its way and is not typing in it.
  const sessionId = state.view?.session_id ?? null;
  useEffect(() => {
    if (!fullscreen || !sessionId) return;
    const idle = () => isIdle(latest.current) && !typingHere();
    const look = () => void actions.refresh(idle);
    const stopWatch = watchForChanges(look, { win: window, doc: document, root: document.documentElement });
    const stopNews = listenForNews(
      () => latest.current.view?.session_id ?? null,
      (news) => {
        // "Show me the map" opens a card that names a mode: the open editor follows it.
        const view = latest.current.view;
        if (news.mode && view && news.version >= view.version && idle()) dispatch({ type: "mode", mode: news.mode });
        look();
      },
    );
    return () => {
      stopWatch();
      stopNews();
    };
  }, [fullscreen, sessionId, actions]);

  if (!ready) return <div className="wg-root wg-empty">{LOADING}</div>;

  const { summary, ui } = state;
  const message = ui.error
    ? { text: errorText(ui.error.code), error: true }
    : ui.notice
      ? { text: ui.notice, error: false }
      : null;

  if (fullscreen) {
    return (
      <div className="wg-root">
        <AppShell
          view={state.view}
          state={state}
          actions={actions}
          dispatch={(pane) => dispatch({ type: "pane", pane })}
        />
      </div>
    );
  }

  return (
    <div className="wg-root">
      {summary ? (
        <InlineCard
          summary={summary}
          message={message}
          onOpenEditor={() => void actions.openEditor()}
          onSecondary={(action) =>
            void (action === "copy" ? actions.copyDraft() : actions.updateDraft())
          }
        />
      ) : (
        <p className="wg-empty" role="status">
          {message?.text ?? NO_STATE}
        </p>
      )}
    </div>
  );
}

chooseBridge().then((bridge) => {
  createRoot(document.getElementById("root")!).render(<App bridge={bridge} />);
});
