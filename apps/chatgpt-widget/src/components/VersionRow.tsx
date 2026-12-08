import type { CheckpointSummary } from "@writing-assistant/contracts";
import { HISTORY_COPY } from "../copy";
import { authorOf, whenLabel } from "../lib/history";

type Props = {
  entry: CheckpointSummary;
  current: boolean;
  selected: boolean;
  onSelect: (seq: number) => void;
};

// One version in the list (8.4): what was done, who did it and when, its name as a tag, and "Current" on the
// newest. The whole row is the button, so it is the same size selected or not.
export function VersionRow({ entry, current, selected, onSelect }: Props) {
  return (
    <li className="wg-version-item">
      <button
        type="button"
        className="wg-version"
        data-wg-version={entry.seq}
        data-current={current || undefined}
        aria-pressed={selected}
        aria-current={current ? "true" : undefined}
        onClick={() => onSelect(entry.seq)}
      >
        <span className="wg-version-line">
          <span className="wg-version-number">{HISTORY_COPY.version(entry.seq)}</span>
          {current && <span className="wg-version-mark">{HISTORY_COPY.current}</span>}
          {entry.label && <span className="wg-version-tag">{entry.label}</span>}
        </span>
        <span className="wg-version-summary">{entry.summary}</span>
        <span className="wg-version-meta">
          {authorOf(entry.channel)}, {whenLabel(entry.at)}
        </span>
      </button>
    </li>
  );
}
