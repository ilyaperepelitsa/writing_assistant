import { describe, expect, it } from "vitest";
import { findingsLine } from "./findings";

describe("the findings line (5.6)", () => {
  it("reads the email's counts: one bare point and two missing details", () => {
    expect(findingsLine({ no_support: 1, open_gap: 2 })).toBe(
      "1 point has nothing behind it. 2 details are missing.",
    );
  });

  it("says the singular and the plural of each code", () => {
    expect(findingsLine({ no_support: 2 })).toBe("2 points have nothing behind them.");
    expect(findingsLine({ requirement_unaddressed: 1 })).toBe("1 requirement has no answer yet.");
    expect(findingsLine({ requirement_unaddressed: 3 })).toBe("3 requirements have no answer yet.");
    expect(findingsLine({ quote_invalid: 1 })).toBe("1 quote no longer matches its source.");
    expect(findingsLine({ quote_invalid: 2 })).toBe("2 quotes no longer match their sources.");
    expect(findingsLine({ open_gap: 1 })).toBe("1 detail is missing.");
    expect(findingsLine({ unconfirmed_evidence: 1 })).toBe("1 suggestion is waiting for you.");
    expect(findingsLine({ unconfirmed_evidence: 2 })).toBe("2 suggestions are waiting for you.");
  });

  it("puts problems first and stops at three clauses", () => {
    expect(
      findingsLine({
        open_gap: 3,
        quote_invalid: 1,
        no_support: 2,
        requirement_unaddressed: 1,
        unconfirmed_evidence: 1,
      }),
    ).toBe(
      "2 points have nothing behind them. 1 requirement has no answer yet. 1 quote no longer matches its source.",
    );
  });

  it("never mentions a hint, and says so when there is nothing to report", () => {
    expect(findingsLine({})).toBe("Every point is backed and nothing is missing.");
    expect(findingsLine({ length_under: 1, over_budget: 2, support_above_target: 1 })).toBe(
      "Every point is backed and nothing is missing.",
    );
    expect(findingsLine({ no_support: 0, open_gap: 0 })).toBe(
      "Every point is backed and nothing is missing.",
    );
  });
});
