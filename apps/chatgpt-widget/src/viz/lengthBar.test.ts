import { describe, expect, it } from "vitest";
import { lengthBar } from "./lengthBar";

const TARGET = { min: 80, max: 140 };

describe("length bar (5.9)", () => {
  it("draws the email as the plan shows it: 83 words against 80 to 140 on a scale to 175", () => {
    const bar = lengthBar({ words: 83, planned: null, target: TARGET });
    expect(bar.scaleMax).toBe(175);
    expect(bar.band.start).toBeCloseTo(80 / 175, 10);
    expect(bar.band.width).toBeCloseTo(60 / 175, 10);
    expect(bar.bar).toBeCloseTo(83 / 175, 10);
    expect(bar.tick).toBeNull();
    expect(bar.left).toBe("83 words");
    expect(bar.right).toBe("aiming for 80 to 140");
    expect(bar.label).toBe("83 words. Target 80 to 140.");
  });

  it("draws the planned count as a tick while it differs from the actual one", () => {
    const bar = lengthBar({ words: 81, planned: 105, target: TARGET });
    expect(bar.tick).toBeCloseTo(105 / 175, 10);
    expect(bar.left).toBe("81 words, 105 after update");
    expect(bar.label).toBe("81 words. 105 after update. Target 80 to 140.");
  });

  it("draws no tick when the draft is in step with the graph", () => {
    const bar = lengthBar({ words: 81, planned: 81, target: TARGET });
    expect(bar.tick).toBeNull();
    expect(bar.left).toBe("81 words");
  });

  it("says by how much a count is outside the range, without changing the bar", () => {
    expect(lengthBar({ words: 176, planned: null, target: TARGET }).left).toBe("176 words, 36 over");
    expect(lengthBar({ words: 64, planned: null, target: TARGET }).left).toBe("64 words, 16 under");
  });

  it("ends the scale at the largest of 1.25 times the maximum, the actual and the planned count", () => {
    expect(lengthBar({ words: 176, planned: null, target: TARGET }).scaleMax).toBe(176);
    expect(lengthBar({ words: 90, planned: 300, target: TARGET }).scaleMax).toBe(300);
    expect(lengthBar({ words: 0, planned: null, target: TARGET }).scaleMax).toBe(175);
  });

  it("starts at zero and says '1 word' in the singular", () => {
    const bar = lengthBar({ words: 1, planned: null, target: TARGET });
    expect(bar.left).toBe("1 word, 79 under");
    expect(bar.bar).toBeCloseTo(1 / 175, 10);
  });
});
