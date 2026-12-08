import { describe, expect, it } from "vitest";
import { contrastRatio, relativeLuminance } from "./contrast";

describe("WCAG contrast", () => {
  it("is 21 for black on white and 1 for a colour on itself", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 5);
    expect(contrastRatio("#FFFFFF", "#000000")).toBeCloseTo(21, 5);
    expect(contrastRatio("#929292", "#929292")).toBe(1);
  });

  it("accepts three-digit and lower-case hex", () => {
    expect(contrastRatio("#000", "#fff")).toBeCloseTo(21, 5);
    expect(relativeLuminance("#fff")).toBe(1);
    expect(relativeLuminance("#000")).toBe(0);
  });

  it("reproduces the ratios the design tokens quote against white (5.5)", () => {
    expect(contrastRatio("#0D0D0D", "#FFFFFF")).toBeCloseTo(19.44, 1);
    expect(contrastRatio("#929292", "#FFFFFF")).toBeCloseTo(3.11, 1);
    expect(contrastRatio("#1F5FBF", "#FFFFFF")).toBeCloseTo(6.09, 1);
  });

  it("reproduces a ratio against the dark background", () => {
    expect(contrastRatio("#ECECEC", "#212121")).toBeCloseTo(13.63, 1);
  });

  it("rejects a colour it cannot read", () => {
    expect(() => contrastRatio("rgb(0 0 0)", "#fff")).toThrow(/colour/);
    expect(() => contrastRatio("#12345", "#fff")).toThrow(/colour/);
  });
});
