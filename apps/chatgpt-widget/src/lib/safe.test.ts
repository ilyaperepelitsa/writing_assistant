import { describe, expect, it } from "vitest";
import { needsFallback, rgbToHex, type TokenColours } from "./safe";

const LIGHT: TokenColours = {
  bg: "#FFFFFF",
  ink3: "#6E6E6E",
  threads: ["#1F5FBF", "#C4490E", "#0B7A5B", "#A8327E", "#7A6400"],
};

describe("needsFallback", () => {
  it("accepts the plan's own light colours", () => {
    expect(needsFallback(LIGHT)).toBe(false);
  });

  it("accepts the plan's own dark colours", () => {
    expect(
      needsFallback({
        bg: "#212121",
        ink3: "#9A9A9A",
        threads: ["#7FB0FF", "#FF9466", "#4CC9A0", "#F08CC6", "#D9BE4A"],
      }),
    ).toBe(false);
  });

  it("asks for the fallback when a host background makes the tertiary ink too faint", () => {
    expect(needsFallback({ ...LIGHT, bg: "#9A9A9A" })).toBe(true);
  });

  it("asks for the fallback when any one thread colour is under 4.5 on the host background", () => {
    // Orange on a mid-grey host: the other four stay above the line, this one does not.
    const threads = [...LIGHT.threads];
    threads[1] = "#E08A5A";
    expect(needsFallback({ ...LIGHT, threads })).toBe(true);
  });

  it("passes at 4.54 and fails at 4.48", () => {
    // #767676 on white is 4.54; #777777 is 4.48.
    expect(needsFallback({ ...LIGHT, ink3: "#767676" })).toBe(false);
    expect(needsFallback({ ...LIGHT, ink3: "#777777" })).toBe(true);
  });
});

describe("rgbToHex", () => {
  it("writes six digits", () => {
    expect(rgbToHex([31, 95, 191])).toBe("#1F5FBF");
    expect(rgbToHex([0, 0, 0])).toBe("#000000");
  });
});
