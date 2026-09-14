import { describe, expect, it } from "vitest";
import { applyReplacement, locateSelector, makeSelector } from "./index";

describe("stand-off text anchors", () => {
  it("matches exact offsets first", () => {
    const text = "Alpha beta gamma.";
    const selector = makeSelector(text, "rev_1", 6, 10, "span");

    expect(locateSelector(text, selector)).toEqual({ start: 6, end: 10, confidence: 1 });
  });

  it("recovers unique moved text", () => {
    const text = "Alpha beta gamma.";
    const selector = makeSelector(text, "rev_1", 6, 10, "span");

    expect(applyReplacement(`Intro. ${text}`, selector, "BETA")).toBe(
      "Intro. Alpha BETA gamma.",
    );
  });

  it("rejects stale selectors", () => {
    const selector = makeSelector("Alpha beta gamma.", "rev_1", 6, 10, "span");

    expect(() => applyReplacement("Alpha theta gamma.", selector, "BETA")).toThrow(
      "selector no longer matches",
    );
  });
});
