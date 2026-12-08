import { NAMES } from "../copy";
import type { SpineEntry } from "../state/selectors";

// What the row becomes in the draft, and how long. Read-only for now: the buttons that change
// the role and the length arrive with the draft (S14/S15).
export function Gutter({ entry }: { entry: SpineEntry }) {
  return (
    <div className="wg-gutter">
      <p className="wg-gutter-becomes">
        {entry.stale && (
          <span
            className="wg-dot"
            role="img"
            aria-label={NAMES.changedSinceDraft}
            title={NAMES.changedSinceDraft}
          />
        )}
        {entry.becomes}
      </p>
      {entry.length !== null && <p className="wg-gutter-length">{entry.length}</p>}
    </div>
  );
}
