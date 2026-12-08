import type { SupportCount } from "@writing-assistant/contracts";
import { plural } from "../copy";

// Support marks (5.9): one 10 px circle for each piece of support, drawn in the order
// filled (in hand), dashed (missing or waiting to be confirmed), thin ring (still wanted).
export type Mark = "filled" | "dashed" | "thin";

const MOST_MARKS = 6;

export function supportMarks(support: SupportCount): Mark[] {
  const thin = Math.max(0, support.want_min - support.have - support.open);
  const marks: Mark[] = [
    ...Array<Mark>(support.have).fill("filled"),
    ...Array<Mark>(support.open).fill("dashed"),
    ...Array<Mark>(thin).fill("thin"),
  ];
  return marks.slice(0, MOST_MARKS);
}

/** Only a point with nothing behind it and something wanted is drawn in the problem colour. */
export function marksAreDanger(support: SupportCount): boolean {
  return support.have === 0 && support.open === 0 && support.want_min > 0;
}

type Words = { toConfirm?: number };

function parts(support: SupportCount, { toConfirm = 0 }: Words, held: string): string[] {
  const confirm = Math.min(toConfirm, support.open);
  const missing = support.open - confirm;
  const out: string[] = [];
  if (support.have > 0) out.push(held);
  if (missing > 0) out.push(`${missing} missing`);
  if (confirm > 0) out.push(`${confirm} to confirm`);
  if (out.length === 0) out.push("nothing yet");
  return out;
}

/** "2 pieces", "1 piece, 1 missing", "3 pieces, 1 to confirm", "nothing yet". */
export function supportWords(support: SupportCount, words: Words = {}): string {
  return parts(support, words, plural(support.have, "piece", "pieces")).join(", ");
}

/** The accessible name of a group of marks: the words, then what was wanted. */
export function supportLabel(support: SupportCount, words: Words = {}): string {
  const held = `${plural(support.have, "piece", "pieces")} of support`;
  const wanted =
    support.want_min === support.want_max
      ? `${support.want_min} wanted`
      : `${support.want_min} to ${support.want_max} wanted`;
  return [...parts(support, words, held), wanted].join(", ");
}

// The ask has no pieces, only details still missing: a dashed ring for each.
export function askMarks(open: number): Mark[] {
  return Array<Mark>(Math.min(Math.max(open, 0), MOST_MARKS)).fill("dashed");
}

export function askWords(open: number): string {
  return open > 0 ? `${open} missing` : "";
}
