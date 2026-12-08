import { describe, expect, it } from "vitest";
import { type DiffRun, diffText } from "./diff";

// Paragraph 2 of E1 and of E2 (06, 6.3): the writer rewords A1 and updates the draft.
const E1_P2 =
  "The billing data is not ready for a 14 January cutover. In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation. The vendor's ledger fix ships on 9 January.";
const E2_P2 =
  "The billing data is not ready for a 14 January cutover. On 4 December, 11 of 38 merchant accounts failed the reconciliation test. The vendor's ledger fix ships on 9 January.";

const kinds = (runs: DiffRun[]) => runs.map((run) => run.kind);
const before = (runs: DiffRun[]) =>
  runs.filter((run) => run.kind !== "added").map((run) => run.text).join("");
const after = (runs: DiffRun[]) =>
  runs.filter((run) => run.kind !== "removed").map((run) => run.text).join("");

describe("diffText (5.8: Show changes)", () => {
  it("E1 to E2, paragraph 2: one removed run and one added run", () => {
    const runs = diffText(E1_P2, E2_P2);
    expect(kinds(runs)).toEqual(["same", "removed", "added", "same"]);
    expect(runs[1]?.text).toBe(
      "In the 4 December test run, 11 of 38 merchant accounts still failed reconciliation. ",
    );
    expect(runs[2]?.text).toBe(
      "On 4 December, 11 of 38 merchant accounts failed the reconciliation test. ",
    );
  });

  it("leaves the sentences that did not change as they are", () => {
    const runs = diffText(E1_P2, E2_P2);
    expect(runs[0]?.text).toBe("The billing data is not ready for a 14 January cutover. ");
    expect(runs[3]?.text).toBe("The vendor's ledger fix ships on 9 January.");
  });

  it("reads back as the old text without the added runs and as the new text without the removed runs", () => {
    const runs = diffText(E1_P2, E2_P2);
    expect(before(runs)).toBe(E1_P2);
    expect(after(runs)).toBe(E2_P2);
  });

  it("marks only the words that changed inside a sentence", () => {
    const runs = diffText(
      "We should move the Atlas cutover to 28 January.",
      "We should move the Atlas cutover to 30 January.",
    );
    expect(runs.map((run) => [run.kind, run.text])).toEqual([
      ["same", "We should move the Atlas cutover to "],
      ["removed", "28 "],
      ["added", "30 "],
      ["same", "January."],
    ]);
  });

  it("does not mark a sentence between two edited ones", () => {
    const runs = diffText(
      "First old. Middle stays. Last old.",
      "First new. Middle stays. Last new.",
    );
    expect(runs.filter((run) => run.kind === "same").some((run) => run.text.includes("Middle stays."))).toBe(true);
    const changed = runs.filter((run) => run.kind !== "same");
    expect(changed.map((run) => [run.kind, run.text])).toEqual([
      ["removed", "old. "],
      ["added", "new. "],
      ["removed", "old."],
      ["added", "new."],
    ]);
    expect(before(runs)).toBe("First old. Middle stays. Last old.");
    expect(after(runs)).toBe("First new. Middle stays. Last new.");
  });

  it("is one same run when nothing changed", () => {
    expect(diffText(E1_P2, E1_P2)).toEqual([{ kind: "same", text: E1_P2 }]);
  });

  it("is one added run when there was nothing before, and one removed run when nothing is left", () => {
    expect(diffText("", "Hello there.")).toEqual([{ kind: "added", text: "Hello there." }]);
    expect(diffText("Hello there.", "")).toEqual([{ kind: "removed", text: "Hello there." }]);
  });

  it("keeps line breaks", () => {
    const runs = diffText("Thanks,\nSam", "Thanks,\nMaya");
    expect(after(runs)).toBe("Thanks,\nMaya");
    expect(before(runs)).toBe("Thanks,\nSam");
  });

  it("has no empty runs", () => {
    for (const [a, b] of [
      [E1_P2, E2_P2],
      ["a b c", "a b c d"],
      ["a b c d", "a b c"],
      ["x", "y"],
    ] as const) {
      expect(diffText(a, b).every((run) => run.text.length > 0)).toBe(true);
    }
  });
});
