import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./tokens.css";
import "./board.css";
import "./draft.css";
import "./viz.css";
import { chooseBridge, type Bridge } from "./bridge";
import { AppShell } from "./components/AppShell";
import { InlineCard } from "./components/InlineCard";
import { errorText } from "./lib/codes";
import { needsFallback, readTokenColours } from "./lib/safe";
import { LOADING, NO_STATE } from "./copy";
import { createActions } from "./state/actions";
import { initialState, reducer, type HostInfo } from "./state/reducer";

const WAITING: HostInfo = {
  theme: "light",
  displayMode: "inline",
  availableModes: ["inline"],
  locale: "en",
};

function App({ bridge }: { bridge: Bridge }) {
  const [state, dispatch] = useReducer(reducer, WAITING, initialState);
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

  // Handlers go in before the host is told we are ready, so no tool result is missed.
  useEffect(() => {
    bridge.onToolResult(
      (summary) => dispatch({ type: "summary", summary }),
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
