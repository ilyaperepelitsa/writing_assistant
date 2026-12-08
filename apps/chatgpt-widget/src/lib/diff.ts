// The word-level diff behind "Show changes" (5.8). It compares sentences first, so a sentence the
// update left alone is never marked, then trims the words the two versions of a changed stretch
// share at its start and end, so a one-word edit marks one word. What is left is one removed run
// and one added run: the writer reads the old words struck through and the new ones underlined.
//
// A "same" run carries the new text's spacing, so reading the runs without the removed ones
// gives the new text exactly, and without the added ones gives the old text up to the spacing at
// its very end.
export type DiffRun = { kind: "same" | "removed" | "added"; text: string };

/** Sentences with the whitespace that follows each, so joining them gives the text back. */
function sentences(text: string): string[] {
  const out: string[] = [];
  const end = /[.!?]["')\]]*\s+/g;
  let start = 0;
  for (let match = end.exec(text); match; match = end.exec(text)) {
    const stop = match.index + match[0].length;
    out.push(text.slice(start, stop));
    start = stop;
  }
  if (start < text.length) out.push(text.slice(start));
  return out;
}

/** Words with the whitespace that follows each; a leading run of whitespace is a token of its own. */
function words(text: string): string[] {
  return text.match(/^\s+|\S+\s*/g) ?? [];
}

/** For two lists, the pairs of indexes of the longest common subsequence, in order. */
function common(a: string[], b: string[]): [number, number][] {
  const table = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      table[i]![j] =
        a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
    }
  }
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

function push(runs: DiffRun[], kind: DiffRun["kind"], text: string): void {
  if (text.length === 0) return;
  const last = runs[runs.length - 1];
  if (last && last.kind === kind) last.text += text;
  else runs.push({ kind, text });
}

/** A changed stretch: the words both versions start and end with stay, the middle is replaced. */
function trim(runs: DiffRun[], before: string, after: string): void {
  const a = words(before);
  const b = words(after);
  const key = (word: string) => word.trim();
  const room = Math.min(a.length, b.length);
  let head = 0;
  while (head < room && key(a[head]!) === key(b[head]!)) head++;
  let tail = 0;
  while (tail < room - head && key(a[a.length - 1 - tail]!) === key(b[b.length - 1 - tail]!)) tail++;
  push(runs, "same", b.slice(0, head).join(""));
  push(runs, "removed", a.slice(head, a.length - tail).join(""));
  push(runs, "added", b.slice(head, b.length - tail).join(""));
  push(runs, "same", b.slice(b.length - tail).join(""));
}

export function diffText(before: string, after: string): DiffRun[] {
  const a = sentences(before);
  const b = sentences(after);
  const pairs = common(
    a.map((s) => s.trim()),
    b.map((s) => s.trim()),
  );
  const runs: DiffRun[] = [];
  let i = 0;
  let j = 0;
  for (const [x, y] of [...pairs, [a.length, b.length] as [number, number]]) {
    if (x > i || y > j) trim(runs, a.slice(i, x).join(""), b.slice(j, y).join(""));
    if (x < a.length) push(runs, "same", b[y]!);
    i = x + 1;
    j = y + 1;
  }
  return runs;
}
