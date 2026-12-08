import { FINDINGS_NONE } from "../copy";

// The inline card's one sentence about what is wrong (5.6). Problems first, at most three
// clauses, hints never: the five codes below are the only ones the card speaks about.
const CLAUSES: ReadonlyArray<readonly [code: string, one: string, many: string]> = [
  ["no_support", "point has nothing behind it.", "points have nothing behind them."],
  ["requirement_unaddressed", "requirement has no answer yet.", "requirements have no answer yet."],
  ["quote_invalid", "quote no longer matches its source.", "quotes no longer match their sources."],
  ["open_gap", "detail is missing.", "details are missing."],
  ["unconfirmed_evidence", "suggestion is waiting for you.", "suggestions are waiting for you."],
];

const MOST_CLAUSES = 3;

export function findingsLine(byCode: Readonly<Record<string, number>>): string {
  const clauses: string[] = [];
  for (const [code, one, many] of CLAUSES) {
    const count = byCode[code] ?? 0;
    if (count > 0) clauses.push(count === 1 ? `1 ${one}` : `${count} ${many}`);
  }
  return clauses.length === 0 ? FINDINGS_NONE : clauses.slice(0, MOST_CLAUSES).join(" ");
}
