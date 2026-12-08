// The server counts characters the way Python does: one per code point. JavaScript strings are
// UTF-16, where an emoji is two units. Every offset that crosses the wire goes through here.

function isHigh(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLow(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

/** Length of the UTF-16 unit run that starts at `index`: 2 for a surrogate pair, else 1. */
function unitsAt(text: string, index: number): number {
  return isHigh(text.charCodeAt(index)) && isLow(text.charCodeAt(index + 1)) ? 2 : 1;
}

export function codePointLength(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i += unitsAt(text, i)) count++;
  return count;
}

/** UTF-16 index of the code point at `offset`; text.length when `offset` runs past the end. */
export function codePointToUtf16(text: string, offset: number): number {
  let index = 0;
  let seen = 0;
  while (seen < offset && index < text.length) {
    index += unitsAt(text, index);
    seen++;
  }
  return index;
}

/** Code-point offset of the UTF-16 index `index`. */
export function utf16ToCodePoint(text: string, index: number): number {
  const end = Math.min(Math.max(index, 0), text.length);
  let count = 0;
  for (let i = 0; i < end; i += unitsAt(text, i)) count++;
  return count;
}

export function sliceByCodePoints(text: string, start: number, end: number): string {
  const from = Math.max(start, 0);
  if (end <= from) return "";
  return text.slice(codePointToUtf16(text, from), codePointToUtf16(text, end));
}

/** Characters of context kept either side of a quote, as the server keeps them (graph/evidence.py). */
const CONTEXT = 32;

/** A point the browser reports inside the source: the rendered segment it is in and where. */
export type SourcePoint = {
  /** Code point of the whole source at which the segment's text starts. */
  base: number;
  /** The segment's text, as the text node holds it. */
  text: string;
  /** UTF-16 offset in that text, as `Range.startOffset` reports it. */
  offset: number;
};

export type SelectedQuote = {
  start: number;
  end: number;
  exact: string;
  prefix: string;
  suffix: string;
  /** How the evidence will read it: "chars:333-388". */
  locator: string;
};

/**
 * What the writer selected in a source, as the server will take it: code points of the whole
 * source, the selection's own words without the spaces and line breaks at either end, and the
 * words round it. Either order of the two points works. Null when nothing is left to quote.
 */
export function selectedQuote(source: string, from: SourcePoint, to: SourcePoint): SelectedQuote | null {
  const a = from.base + utf16ToCodePoint(from.text, from.offset);
  const b = to.base + utf16ToCodePoint(to.text, to.offset);
  const total = codePointLength(source);
  let start = Math.max(Math.min(a, b), 0);
  let end = Math.min(Math.max(a, b), total);
  const blank = (at: number) => /^\s$/.test(sliceByCodePoints(source, at, at + 1));
  while (start < end && blank(start)) start++;
  while (end > start && blank(end - 1)) end--;
  if (end <= start) return null;
  return {
    start,
    end,
    exact: sliceByCodePoints(source, start, end),
    prefix: sliceByCodePoints(source, start - CONTEXT, start),
    suffix: sliceByCodePoints(source, end, end + CONTEXT),
    locator: `chars:${start}-${end}`,
  };
}
