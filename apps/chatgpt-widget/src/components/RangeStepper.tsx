import { Minus, Plus } from "lucide-react";
import { STYLE_COPY } from "../copy";
import { type Bounds, canStep, stepRange } from "../lib/style";
import type { IntRange } from "@writing-assistant/contracts";

type Props = {
  /** What the range is of: "Words in a sentence". */
  label: string;
  /** The unit, shown after the range: "sentences". */
  unit: string;
  range: IntRange;
  bounds: Bounds;
  /** The value comes from the document, not from this node: drawn quieter. */
  inherited?: boolean;
  onChange: (next: IntRange) => void;
};

// Two numbers, each with a minus and a plus (5.7). The number takes the arrow keys, so a keyboard
// reaches it in one stop; the buttons are for the pointer. A button at a bound is disabled.
export function RangeStepper({ label, unit, range, bounds, inherited = false, onChange }: Props) {
  const end = (which: "min" | "max") => {
    const name = which === "min" ? STYLE_COPY.lower(label) : STYLE_COPY.higher(label);
    const press = (direction: 1 | -1) => onChange(stepRange(range, which, direction, bounds));
    const lowest = which === "min" ? bounds.low : range.min;
    const highest = which === "min" ? range.max : bounds.high;
    return (
      <span className="wg-stepper-end">
        <button
          type="button"
          className="wg-step"
          tabIndex={-1}
          aria-label={`${STYLE_COPY.less}: ${name}`}
          disabled={!canStep(range, which, -1, bounds)}
          onClick={() => press(-1)}
        >
          <Minus size={14} aria-hidden="true" />
        </button>
        <span
          className="wg-step-value"
          role="spinbutton"
          tabIndex={0}
          aria-label={name}
          aria-valuenow={range[which]}
          aria-valuemin={lowest}
          aria-valuemax={highest}
          onKeyDown={(event) => {
            const direction =
              event.key === "ArrowUp" || event.key === "ArrowRight"
                ? 1
                : event.key === "ArrowDown" || event.key === "ArrowLeft"
                  ? -1
                  : 0;
            if (direction === 0) return;
            event.preventDefault();
            if (canStep(range, which, direction, bounds)) press(direction);
          }}
        >
          {range[which]}
        </span>
        <button
          type="button"
          className="wg-step"
          tabIndex={-1}
          aria-label={`${STYLE_COPY.more}: ${name}`}
          disabled={!canStep(range, which, 1, bounds)}
          onClick={() => press(1)}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </span>
    );
  };
  return (
    <div className="wg-stepper" role="group" aria-label={label} data-inherited={inherited || undefined}>
      <p className="wg-stepper-head">
        <span className="wg-stepper-label">{label}</span>
        <span className="wg-stepper-unit">{unit}</span>
      </p>
      <div className="wg-stepper-row">
        {end("min")}
        <span className="wg-stepper-to" aria-hidden="true">
          to
        </span>
        {end("max")}
      </div>
    </div>
  );
}
