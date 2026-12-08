import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import "./tokens.css";
import "./board.css";
import "./viz.css";
import { chooseBridge, type Bridge } from "./bridge";
import { InlineCard } from "./components/InlineCard";
import { errorText } from "./lib/codes";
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
    () => createActions(bridge, dispatch, () => latest.current.summary),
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
    document.documentElement.dataset.theme = state.host.theme;
    document.documentElement.dataset.display = state.host.displayMode;
  }, [state.host.theme, state.host.displayMode]);

  if (!ready) return <div className="wg-root wg-empty">{LOADING}</div>;

  const { summary, ui } = state;
  const message = ui.error
    ? { text: errorText(ui.error.code), error: true }
    : ui.notice
      ? { text: ui.notice, error: false }
      : null;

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
