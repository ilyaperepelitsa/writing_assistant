import type { GraphSummary } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import { cardAction, readerLine, threadColour } from "./selectors";

type Draft = GraphSummary["draft"];
const draft = (status: Draft["status"], out_of_date = 0): Draft => ({
  status,
  words: 83,
  target: { min: 80, max: 140 },
  out_of_date,
});

describe("the card's second action (5.6)", () => {
  it("is Copy draft when the draft is in step with the graph", () => {
    expect(cardAction(draft("in_sync"))).toBe("copy");
  });

  it("is Update draft while any paragraph is out of date or out of order", () => {
    expect(cardAction(draft("out_of_date", 1))).toBe("update");
    expect(cardAction(draft("in_sync", 2))).toBe("update");
    expect(cardAction(draft("reordered"))).toBe("update");
  });

  it("is Write draft for a graph with no draft at all", () => {
    expect(cardAction(draft("none"))).toBe("write");
  });
});

describe("the reader line", () => {
  it("names the kind of document, then the reader", () => {
    expect(readerLine("email", "Dana Okafor, VP Operations")).toBe(
      "Email to Dana Okafor, VP Operations",
    );
    expect(readerLine("cover_letter", "the hiring manager at a logistics firm")).toBe(
      "Cover letter to the hiring manager at a logistics firm",
    );
  });
});

describe("thread colours", () => {
  it("takes the five thread colours in turn by thread number", () => {
    expect(threadColour(1)).toBe("var(--wg-thread-1)");
    expect(threadColour(5)).toBe("var(--wg-thread-5)");
    expect(threadColour(6)).toBe("var(--wg-thread-1)");
  });

  it("has no colour for a point that is not in the draft", () => {
    expect(threadColour(null)).toBe("transparent");
  });
});
