import type { IntRange } from "@writing-assistant/contracts";

// The ranges a writer can set, and how a stepper moves them (5.7 RangeStepper). The bounds are
// the server's (2.8, rules.py): a value outside them is refused with style_out_of_bounds, so the
// buttons never offer one.

export type Bounds = { low: number; high: number; step?: number };

export const SENTENCES: Bounds = { low: 1, high: 16 };
export const WORDS: Bounds = { low: 3, high: 60 };
export const SUPPORT: Bounds = { low: 0, high: 6 };
/** The whole document's target length. The server only asks for a non-negative range. */
export const TARGET: Bounds = { low: 20, high: 600, step: 10 };

type End = "min" | "max";

/** The range after one press of the minus (-1) or plus (+1) at the low or high end. */
export function stepRange(range: IntRange, end: End, direction: 1 | -1, bounds: Bounds): IntRange {
  const step = bounds.step ?? 1;
  if (end === "min") {
    const min = Math.min(Math.max(range.min + direction * step, bounds.low), range.max);
    // Never move the other way than the button says, whatever the clamp did.
    return { min: direction === 1 ? Math.max(min, range.min) : Math.min(min, range.min), max: range.max };
  }
  const max = Math.max(Math.min(range.max + direction * step, bounds.high), range.min);
  return { min: range.min, max: direction === 1 ? Math.max(max, range.max) : Math.min(max, range.max) };
}

/** Whether the button would change anything: a button that cannot is disabled. */
export function canStep(range: IntRange, end: End, direction: 1 | -1, bounds: Bounds): boolean {
  const next = stepRange(range, end, direction, bounds);
  return next.min !== range.min || next.max !== range.max;
}

/** "2 to 4", or the one number when the two ends are the same. */
export function rangeText(range: IntRange): string {
  return range.min === range.max ? `${range.min}` : `${range.min} to ${range.max}`;
}
