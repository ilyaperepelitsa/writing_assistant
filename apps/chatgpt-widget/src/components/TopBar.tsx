import type { GraphSummary } from "@writing-assistant/contracts";
import { NAMES } from "../copy";
import type { Pane } from "../state/reducer";
import { readerLine } from "../state/selectors";

type Props = { summary: GraphSummary; pane: Pane; onPane: (pane: Pane) => void };

// The document's name and who it is for, and (when only one pane fits) the switch between the
// structure and the draft. Style, Sources and the update button arrive with the draft (S14/S15).
export function TopBar({ summary, pane, onPane }: Props) {
  return (
    <header className="wg-topbar">
      <div className="wg-topbar-name">
        <h1 className="wg-topbar-title">{summary.title}</h1>
        <p className="wg-topbar-reader">{readerLine(summary.doc_type, summary.reader)}</p>
      </div>
      <div className="wg-switch" role="group" aria-label={`${NAMES.structure} / ${NAMES.draft}`}>
        {(["structure", "draft"] as const).map((name) => (
          <button
            key={name}
            type="button"
            className="wg-button wg-switch-button"
            aria-pressed={pane === name}
            onClick={() => onPane(name)}
          >
            {name === "structure" ? NAMES.structure : NAMES.draft}
          </button>
        ))}
      </div>
    </header>
  );
}
