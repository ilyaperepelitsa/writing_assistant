import { describe, expect, it } from "vitest";
import { codePointLength, codePointToUtf16, sliceByCodePoints, utf16ToCodePoint } from "./offsets";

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
