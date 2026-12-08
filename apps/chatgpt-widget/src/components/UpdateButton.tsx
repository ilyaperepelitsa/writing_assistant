import type { GraphSummary } from "@writing-assistant/contracts";
import { UPDATE_LABELS } from "../copy";
import { updateButton } from "../state/selectors";

// The widest label sets the button's width, so it keeps one width through all of them (5.7).
// The room is reserved by a pseudo-element, so it is not text the button says.
const WIDEST = [...UPDATE_LABELS].sort((a, b) => b.length - a.length)[0];
const RESERVED = `${WIDEST}  99`;

type Props = { draft: GraphSummary["draft"]; writing: boolean; onPress: () => void };

// The one primary button of the top bar. It says what pressing it does: write the draft, update
// it (and how many paragraphs that rewrites), or that nothing is left to do. It never disables
// itself in a way that drops focus: "Writing…" and "Up to date" are aria-disabled and ignore a press.
export function UpdateButton({ draft, writing, onPress }: Props) {
  const button = updateButton(draft, writing);
  return (
    <button
      type="button"
      className="wg-button wg-button-primary wg-update"
      data-wg-update
      data-widest={RESERVED}
      aria-disabled={button.disabled || undefined}
      aria-label={button.count !== null ? `${button.label}, ${button.count} out of date` : undefined}
      onClick={() => {
        if (!button.disabled) onPress();
      }}
    >
      <span className="wg-update-label">
        {button.label}
        {button.count !== null && (
          <span className="wg-update-count" aria-hidden="true">
            {button.count}
          </span>
        )}
      </span>
    </button>
  );
}
