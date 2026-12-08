import { describe, expect, it } from "vitest";
import { sourceUseText } from "./sourceUse";

describe("where a source is used (8.5)", () => {
  it("counts the quotes and names the paragraphs by number", () => {
    expect(sourceUseText({ quotes: 3, paragraphs: ["Paragraph 2 of 5", "Paragraph 3 of 5"] })).toBe(
      "3 quotes, used in paragraphs 2 and 3",
    );
  });

  it("says one quote and one paragraph in the singular", () => {
    expect(sourceUseText({ quotes: 1, paragraphs: ["Paragraph 1 of 4"] })).toBe("1 quote, used in paragraph 1");
  });

  it("lists three or more with commas and an 'and'", () => {
    expect(
      sourceUseText({ quotes: 4, paragraphs: ["Paragraph 1 of 5", "Paragraph 2 of 5", "Paragraph 4 of 5"] }),
    ).toBe("4 quotes, used in paragraphs 1, 2 and 4");
  });

  it("says a source is not used yet when no paragraph rests on it", () => {
    expect(sourceUseText({ quotes: 2, paragraphs: [] })).toBe("Not used yet");
    expect(sourceUseText(undefined)).toBe("Not used yet");
  });

  it("keeps a label it cannot read as a number rather than losing it", () => {
    expect(sourceUseText({ quotes: 1, paragraphs: ["The ask"] })).toBe("1 quote, used in The ask");
  });
});
