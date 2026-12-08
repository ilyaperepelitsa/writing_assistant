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
