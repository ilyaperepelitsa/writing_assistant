import type { IntRange } from "@writing-assistant/contracts";
import { plural } from "../copy";

// The length bar (5.9). Everything is a fraction of the scale, 0 to 1, so the component only
// has to multiply by its width.
export type LengthBar = {
  scaleMax: number;
  band: { start: number; width: number };
  bar: number;
  tick: number | null;
  left: string;
  right: string;
  label: string;
};

export function lengthBar(input: {
  words: number;
  planned: number | null;
  target: IntRange;
}): LengthBar {
  const { words, planned, target } = input;
  const scaleMax = Math.max(1.25 * target.max, words, planned ?? 0);
  const showTick = planned !== null && planned !== words;

  const spoken = plural(words, "word", "words");
  const outside =
    words > target.max
      ? `${words - target.max} over`
      : words < target.min
        ? `${target.min - words} under`
        : null;
  const after = showTick ? `${planned} after update` : null;

  return {
    scaleMax,
    band: { start: target.min / scaleMax, width: (target.max - target.min) / scaleMax },
    bar: words / scaleMax,
    tick: showTick ? planned / scaleMax : null,
    left: [spoken, outside, after].filter(Boolean).join(", "),
    right: `aiming for ${target.min} to ${target.max}`,
    label: [`${spoken}.`, after && `${after}.`, `Target ${target.min} to ${target.max}.`]
      .filter(Boolean)
      .join(" "),
  };
}
