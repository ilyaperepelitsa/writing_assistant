import type { BoardMode } from "@writing-assistant/contracts";
import { useRef } from "react";
import { MODE_COPY } from "../copy";

const MODES: BoardMode[] = ["board", "map", "document"];

type Props = { mode: BoardMode; onMode: (mode: BoardMode) => void };

// Board, Map and Document: three ways to look at the same graph (8.3). One tab stop; the arrow keys
// move between the three and take the choice with them. Its width is fixed in CSS so the bar stays still.
export function ModeSwitch({ mode, onMode }: Props) {
  const group = useRef<HTMLDivElement>(null);

  const move = (event: React.KeyboardEvent, from: BoardMode) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const edge = event.key === "Home" ? 0 : event.key === "End" ? MODES.length - 1 : null;
    if (step === 0 && edge === null) return;
    event.preventDefault();
    const at = edge ?? (MODES.indexOf(from) + step + MODES.length) % MODES.length;
    onMode(MODES[at]);
    group.current?.querySelectorAll<HTMLElement>('[role="tab"]')[at]?.focus();
  };

  return (
    <div className="wg-modes" role="tablist" aria-label={MODE_COPY.label} ref={group}>
      {MODES.map((name) => (
        <button
          key={name}
          type="button"
          role="tab"
          id={`wg-mode-${name}`}
          className="wg-button wg-mode"
          aria-selected={mode === name}
          aria-controls="wg-mode-panel"
          tabIndex={mode === name ? 0 : -1}
          onClick={() => onMode(name)}
          onKeyDown={(event) => move(event, name)}
        >
          {MODE_COPY[name]}
        </button>
      ))}
    </div>
  );
}
