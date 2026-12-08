import { describe, expect, it } from "vitest";
import { askMarks, askWords, marksAreDanger, supportLabel, supportMarks, supportWords } from "./marks";

const sup = (have: number, open: number, want_min = 1, want_max = 3) => ({
  have,
  open,
  want_min,
  want_max,
});

describe("support marks (5.9)", () => {
  it("two pieces of support against a wanted 1 to 3 are two filled marks", () => {
    expect(supportMarks(sup(2, 0))).toEqual(["filled", "filled"]);
  });

  it("nothing at all against a wanted minimum of 1 is one thin ring", () => {
    expect(supportMarks(sup(0, 0))).toEqual(["thin"]);
  });

  it("one piece and one gap is one filled mark and one dashed ring", () => {
    expect(supportMarks(sup(1, 1))).toEqual(["filled", "dashed"]);
  });

  it("draws a thin ring for each piece still short of the minimum, after the others", () => {
    expect(supportMarks(sup(1, 0, 3))).toEqual(["filled", "thin", "thin"]);
    expect(supportMarks(sup(1, 1, 3))).toEqual(["filled", "dashed", "thin"]);
  });

  it("draws no ring for room up to the maximum", () => {
    expect(supportMarks(sup(1, 0, 1, 3))).toEqual(["filled"]);
  });

  it("stops at six marks and draws nothing when nothing is wanted or held", () => {
    expect(supportMarks(sup(9, 0))).toHaveLength(6);
    expect(supportMarks(sup(0, 0, 0, 0))).toEqual([]);
  });

  it("only the empty point is drawn in the problem colour", () => {
    expect(marksAreDanger(sup(0, 0))).toBe(true);
    expect(marksAreDanger(sup(0, 1))).toBe(false);
    expect(marksAreDanger(sup(1, 0, 3))).toBe(false);
    expect(marksAreDanger(sup(0, 0, 0, 0))).toBe(false);
  });
});

describe("support words (06 E1)", () => {
  it("says what is there, then what is missing", () => {
    expect(supportWords(sup(2, 0))).toBe("2 pieces");
    expect(supportWords(sup(1, 0))).toBe("1 piece");
    expect(supportWords(sup(1, 1))).toBe("1 piece, 1 missing");
    expect(supportWords(sup(0, 0))).toBe("nothing yet");
    expect(supportWords(sup(0, 1))).toBe("1 missing");
  });

  it("separates a suggestion waiting to be confirmed from a missing detail", () => {
    expect(supportWords(sup(3, 1), { toConfirm: 1 })).toBe("3 pieces, 1 to confirm");
    expect(supportWords(sup(2, 2), { toConfirm: 1 })).toBe("2 pieces, 1 missing, 1 to confirm");
  });

  it("gives the group a label with the target in it", () => {
    expect(supportLabel(sup(2, 0))).toBe("2 pieces of support, 1 to 3 wanted");
    expect(supportLabel(sup(0, 0))).toBe("nothing yet, 1 to 3 wanted");
    expect(supportLabel(sup(1, 1))).toBe("1 piece of support, 1 missing, 1 to 3 wanted");
    expect(supportLabel(sup(2, 0, 2, 2))).toBe("2 pieces of support, 2 wanted");
  });
});

describe("the ask's mark", () => {
  it("is a dashed ring for each missing detail, with words only while something is missing", () => {
    expect(askMarks(1)).toEqual(["dashed"]);
    expect(askWords(1)).toBe("1 missing");
    expect(askWords(2)).toBe("2 missing");
    expect(askMarks(0)).toEqual([]);
    expect(askWords(0)).toBe("");
  });
});
