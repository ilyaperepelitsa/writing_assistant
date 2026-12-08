import { useEffect, useState } from "react";
import { errorText } from "../lib/codes";
import type { State } from "../state/reducer";

const SHOWN_FOR_MS = 4000;

// The board's one polite live region. A notice shows for four seconds. An error is spoken here
// and drawn where it happened (at the node, or in the banner), so it is only hidden from sight.
export function Toast({ ui }: { ui: State["ui"] }) {
  const [shown, setShown] = useState(false);
  const notice = ui.notice;

  useEffect(() => {
    if (!notice) {
      setShown(false);
      return;
    }
    setShown(true);
    const timer = setTimeout(() => setShown(false), SHOWN_FOR_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const text = ui.error ? errorText(ui.error.code) : shown && notice ? notice : "";
  return (
    <div className="wg-toast-region">
      <p
        className={text && !ui.error ? "wg-toast" : "wg-toast wg-visually-hidden"}
        role="status"
        aria-live="polite"
      >
        {text}
      </p>
    </div>
  );
}
