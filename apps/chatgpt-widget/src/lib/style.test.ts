import { describe, expect, it } from "vitest";
import { canStep, rangeText, SENTENCES, stepRange, SUPPORT, TARGET, WORDS } from "./style";

describe("bounds (2.8: those of the ParagraphPlan)", () => {
  it("are the server's: sentences 1 to 16, words 3 to 60, support 0 to 6", () => {
    expect(SENTENCES).toMatchObject({ low: 1, high: 16 });
    expect(WORDS).toMatchObject({ low: 3, high: 60 });
    expect(SUPPORT).toMatchObject({ low: 0, high: 6 });
  });
});

describe("stepRange (5.7 RangeStepper: a minus and a plus at each end)", () => {
  it("moves the low end and the high end by one", () => {
    const range = { min: 2, max: 4 };
    expect(stepRange(range, "min", 1, SENTENCES)).toEqual({ min: 3, max: 4 });
    expect(stepRange(range, "min", -1, SENTENCES)).toEqual({ min: 1, max: 4 });
    expect(stepRange(range, "max", 1, SENTENCES)).toEqual({ min: 2, max: 5 });
    expect(stepRange(range, "max", -1, SENTENCES)).toEqual({ min: 2, max: 3 });
  });

  it("never lets the low end rise above the high end, or the high end fall below the low end", () => {
    expect(stepRange({ min: 3, max: 3 }, "min", 1, SENTENCES)).toEqual({ min: 3, max: 3 });
    expect(stepRange({ min: 3, max: 3 }, "max", -1, SENTENCES)).toEqual({ min: 3, max: 3 });
  });

  it("stays inside the bounds", () => {
    expect(stepRange({ min: 1, max: 4 }, "min", -1, SENTENCES)).toEqual({ min: 1, max: 4 });
    expect(stepRange({ min: 2, max: 16 }, "max", 1, SENTENCES)).toEqual({ min: 2, max: 16 });
    expect(stepRange({ min: 0, max: 2 }, "min", -1, SUPPORT)).toEqual({ min: 0, max: 2 });
  });

  it("moves a target in tens and stops on the one that fits", () => {
    expect(TARGET.step).toBe(10);
    expect(stepRange({ min: 80, max: 140 }, "min", -1, TARGET)).toEqual({ min: 70, max: 140 });
    expect(stepRange({ min: 80, max: 140 }, "max", -1, TARGET)).toEqual({ min: 80, max: 130 });
    // Ten up from 95 would pass the high end of 100: it stops at the high end.
    expect(stepRange({ min: 95, max: 100 }, "min", 1, TARGET)).toEqual({ min: 100, max: 100 });
  });
});

describe("canStep (the button is disabled at a bound)", () => {
  it("is false exactly where stepRange changes nothing", () => {
    expect(canStep({ min: 1, max: 4 }, "min", -1, SENTENCES)).toBe(false);
    expect(canStep({ min: 1, max: 4 }, "min", 1, SENTENCES)).toBe(true);
    expect(canStep({ min: 2, max: 16 }, "max", 1, SENTENCES)).toBe(false);
    expect(canStep({ min: 3, max: 3 }, "min", 1, SENTENCES)).toBe(false);
    expect(canStep({ min: 3, max: 3 }, "max", -1, SENTENCES)).toBe(false);
    expect(canStep({ min: 3, max: 3 }, "max", 1, SENTENCES)).toBe(true);
  });
});

describe("rangeText", () => {
  it("reads 'a to b', and the one number when the two are equal", () => {
    expect(rangeText({ min: 2, max: 4 })).toBe("2 to 4");
    expect(rangeText({ min: 1, max: 1 })).toBe("1");
  });
});
