import { describe, expect, it } from "vitest";
import email from "../state/fixtures/email-board.json";
import {
  codePointLength,
  codePointToUtf16,
  type SourcePoint,
  selectedQuote,
  sliceByCodePoints,
  utf16ToCodePoint,
} from "./offsets";

// The server counts characters as Python does: one per code point. JavaScript strings count
// UTF-16 units, so an emoji is two and a combining accent is one more than the letter alone.
const WITH_EMOJI = "Ça va 😀 — the deadline is 28 January.";
const WITH_COMBINING = "é 😀 deadline";

describe("code-point offsets", () => {
  it("slices by code points when an emoji comes before the span", () => {
    // 'deadline' starts at code point 14 and ends at 22; in UTF-16 it starts at 15.
    expect(sliceByCodePoints(WITH_EMOJI, 14, 22)).toBe("deadline");
    expect(WITH_EMOJI.slice(14, 22)).not.toBe("deadline");
  });

  it("slices by code points when a combining accent and an emoji come before the span", () => {
    expect(sliceByCodePoints(WITH_COMBINING, 5, 13)).toBe("deadline");
    expect(WITH_COMBINING.slice(5, 13)).not.toBe("deadline");
  });

  it("keeps an emoji whole inside the span", () => {
    expect(sliceByCodePoints(WITH_EMOJI, 6, 7)).toBe("😀");
    expect(sliceByCodePoints(WITH_EMOJI, 5, 8)).toBe(" 😀 ");
  });

  it("counts code points, not UTF-16 units", () => {
    expect(codePointLength("😀")).toBe(1);
    expect(codePointLength("é")).toBe(2);
    expect(codePointLength("")).toBe(0);
    expect(codePointLength(WITH_EMOJI)).toBe(WITH_EMOJI.length - 1);
  });

  it("converts both ways between the two kinds of offset", () => {
    expect(utf16ToCodePoint(WITH_EMOJI, 15)).toBe(14);
    expect(codePointToUtf16(WITH_EMOJI, 14)).toBe(15);
    for (let cp = 0; cp <= codePointLength(WITH_COMBINING); cp++) {
      expect(utf16ToCodePoint(WITH_COMBINING, codePointToUtf16(WITH_COMBINING, cp))).toBe(cp);
    }
  });

  it("clamps offsets that run past either end and returns nothing for a reversed span", () => {
    expect(sliceByCodePoints("abc", -4, 2)).toBe("ab");
    expect(sliceByCodePoints("abc", 1, 99)).toBe("bc");
    expect(sliceByCodePoints("abc", 2, 1)).toBe("");
    expect(codePointToUtf16("😀a", 99)).toBe(3);
  });
});

// E3 (06, 6.3): the writer selects this sentence of the cutover notes and quotes it under C.
const NOTES = email.graph.sources[0]!;
const SUPPORT = "Support has no trained cover for the week of 11 January";

/** Where the browser reports a selection that begins or ends inside one rendered segment. */
function inside(base: number, text: string, offset: number): SourcePoint {
  return { base, text, offset };
}

describe("a selection in a source (5.7: Quote from a source)", () => {
  // The drawer renders the notes as plain segments around the quoted ones; the support line sits
  // in the last plain segment, which starts at the end of the last quoted span before it.
  const base = NOTES.text.indexOf("\n- Support has no trained cover") - 40;
  const segment = NOTES.text.slice(base);
  const at = segment.indexOf(SUPPORT);

  it("maps the selected sentence to chars:333-388", () => {
    const quote = selectedQuote(
      NOTES.text,
      inside(base, segment, at),
      inside(base, segment, at + SUPPORT.length),
    );
    expect(quote).toEqual({
      start: 333,
      end: 388,
      exact: SUPPORT,
      prefix: NOTES.text.slice(301, 333),
      suffix: NOTES.text.slice(388, 420),
      locator: "chars:333-388",
    });
  });

  it("gives the same span when the writer drags backwards", () => {
    const forward = selectedQuote(NOTES.text, inside(base, segment, at), inside(base, segment, at + SUPPORT.length));
    const backward = selectedQuote(NOTES.text, inside(base, segment, at + SUPPORT.length), inside(base, segment, at));
    expect(backward).toEqual(forward);
  });

  it("joins a selection that starts in one segment and ends in the next", () => {
    const cut = at + 8;
    const first = segment.slice(0, cut);
    const second = segment.slice(cut);
    const quote = selectedQuote(
      NOTES.text,
      inside(base, first, at),
      inside(base + codePointLength(first), second, SUPPORT.length - 8),
    );
    expect(quote?.locator).toBe("chars:333-388");
  });

  it("leaves out the spaces and line breaks the drag picked up at either end", () => {
    const quote = selectedQuote(
      NOTES.text,
      inside(base, segment, at - 1),
      inside(base, segment, at + SUPPORT.length),
    );
    expect(quote?.start).toBe(333);
    const text = "Alpha beta. Gamma delta.\n- Next";
    const from = text.indexOf(" Gamma");
    const trailing = selectedQuote(text, inside(0, text, from), inside(0, text, text.indexOf("- Next")));
    expect(trailing).toMatchObject({ exact: "Gamma delta.", start: 12, end: 24 });
  });

  it("counts code points, so an emoji before the selection does not move it", () => {
    const text = "Call 😀 Maya. The deadline is Friday.";
    const from = text.indexOf("The deadline");
    const quote = selectedQuote(text, inside(0, text, from), inside(0, text, text.length));
    expect(quote).toMatchObject({ start: 13, end: 36, exact: "The deadline is Friday.", locator: "chars:13-36" });
    expect(quote?.prefix).toBe("Call 😀 Maya. ");
    expect(quote?.suffix).toBe("");
  });

  it("is nothing when the selection is empty or only spaces", () => {
    expect(selectedQuote(NOTES.text, inside(0, NOTES.text, 10), inside(0, NOTES.text, 10))).toBeNull();
    const spaces = "a   b";
    expect(selectedQuote(spaces, inside(0, spaces, 1), inside(0, spaces, 4))).toBeNull();
  });
});
