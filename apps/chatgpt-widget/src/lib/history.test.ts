import type { CheckpointSummary, GraphEdge, GraphNode, NodeChange } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import { authorOf, chartShape, groupChanges, whenLabel, wordsText } from "./history";

function entry(seq: number, words: number | null, over: Partial<CheckpointSummary> = {}): CheckpointSummary {
  return {
    seq,
    at: "2026-12-09T12:41:00",
    cause: "change",
    channel: "board",
    summary: "1 detail edited.",
    label: null,
    graph_version: seq,
    words,
    restored_from: null,
    ...over,
  };
}

// The email session after E1 (version 1: 83 words) and E2 (a detail edited, then a paragraph rewritten).
const E2 = [entry(3, 81), entry(2, 83), entry(1, 83)];
const TARGET = { min: 80, max: 120 };

describe("who made a version", () => {
  it("names the four channels the way the writer knows them", () => {
    expect(authorOf("board")).toBe("You");
    expect(authorOf("model")).toBe("ChatGPT");
    expect(authorOf("web")).toBe("The web app");
    expect(authorOf("server")).toBe("Writing Assistant");
  });

  it("does not hide a channel it has no word for", () => {
    expect(authorOf("elsewhere")).toBe("elsewhere");
  });
});

describe("when a version was made", () => {
  const now = new Date(2026, 11, 9, 15, 0);

  it("is the clock time alone for today", () => {
    expect(whenLabel("2026-12-09T12:41:00", now)).toBe("12:41");
    expect(whenLabel("2026-12-09T09:05:00", now)).toBe("09:05");
  });

  it("adds the date for another day, and the year for another year", () => {
    expect(whenLabel("2026-12-08T12:41:00", now)).toBe("8 Dec, 12:41");
    expect(whenLabel("2025-01-02T07:00:00", now)).toBe("2 Jan 2025, 07:00");
  });

  it("gives the raw text back when it is not a time", () => {
    expect(whenLabel("not a time", now)).toBe("not a time");
  });
});

describe("the text equivalent of the words-over-time mark", () => {
  it("reads first value, current value and target (8.4)", () => {
    expect(wordsText(E2, 3, TARGET)).toBe("83 words at version 1, 81 now; target 80 to 120.");
  });

  it("says 105 now when the draft grew", () => {
    expect(wordsText([entry(2, 105), entry(1, 83)], 2, TARGET)).toBe(
      "83 words at version 1, 105 now; target 80 to 120.",
    );
  });

  it("skips the checkpoints made before a first draft", () => {
    expect(wordsText([entry(3, 83), entry(2, 83), entry(1, null)], 3, TARGET)).toBe(
      "83 words at version 2, 83 now; target 80 to 120.",
    );
  });

  it("says it once when there is a single value", () => {
    expect(wordsText([entry(1, 83)], 1, TARGET)).toBe("83 words now; target 80 to 120.");
    expect(wordsText([entry(1, 1)], 1, TARGET)).toBe("1 word now; target 80 to 120.");
  });

  it("names the version, not 'now', when the newest one shown is not the current one", () => {
    expect(wordsText([entry(2, 90), entry(1, 83)], 5, TARGET)).toBe(
      "83 words at version 1, 90 at version 2; target 80 to 120.",
    );
  });

  it("says there is no draft when none has words", () => {
    expect(wordsText([entry(1, null)], 1, TARGET)).toBe("No draft in the history yet.");
    expect(wordsText([], 0, TARGET)).toBe("No draft in the history yet.");
  });
});

describe("the shape of the mark", () => {
  const SIZE = { width: 200, height: 60, pad: 8 };

  it("puts the oldest on the left and the newest on the right, x by seq", () => {
    const { dots } = chartShape(E2, TARGET, SIZE);
    expect(dots.map((d) => d.seq)).toEqual([1, 2, 3]);
    expect(dots[0]!.x).toBe(8);
    expect(dots[2]!.x).toBe(192);
    expect(dots[1]!.x).toBe(100);
  });

  it("spaces by seq, not by position, when a seq is missing", () => {
    const { dots } = chartShape([entry(5, 90), entry(2, 83), entry(1, 83)], TARGET, SIZE);
    expect(dots.map((d) => d.x)).toEqual([8, 8 + 184 / 4, 192]);
  });

  it("draws more words higher up", () => {
    const { dots } = chartShape([entry(2, 105), entry(1, 83)], TARGET, SIZE);
    expect(dots[1]!.y).toBeLessThan(dots[0]!.y);
  });

  it("keeps the whole target band and every dot inside the box", () => {
    const { dots, band } = chartShape([entry(3, 300), entry(2, 10), entry(1, 83)], TARGET, SIZE);
    for (const d of dots) {
      expect(d.y).toBeGreaterThanOrEqual(8);
      expect(d.y).toBeLessThanOrEqual(52);
    }
    expect(band.y).toBeGreaterThanOrEqual(8);
    expect(band.y + band.height).toBeLessThanOrEqual(52);
    expect(band.height).toBeGreaterThan(0);
  });

  it("puts the band exactly where the target says relative to the dots", () => {
    const { dots, band } = chartShape([entry(2, 120), entry(1, 80)], TARGET, SIZE);
    expect(dots[1]!.y).toBeCloseTo(band.y, 5); // 120 words, the top of the band
    expect(dots[0]!.y).toBeCloseTo(band.y + band.height, 5); // 80 words, the bottom
  });

  it("is one dot, centred, for a single checkpoint", () => {
    const { dots } = chartShape([entry(1, 83)], TARGET, SIZE);
    expect(dots).toHaveLength(1);
    expect(dots[0]!.x).toBe(100);
  });

  it("leaves out the checkpoints with no words", () => {
    const { dots } = chartShape([entry(2, 83), entry(1, null)], TARGET, SIZE);
    expect(dots.map((d) => d.seq)).toEqual([2]);
  });
});


describe("which point a change in the graph belongs to", () => {
  const node = (id: string, kind: GraphNode["kind"], thread: number | null = null): GraphNode =>
    ({ id, kind, text: id, thread }) as GraphNode;
  const edge = (source: string, target: string, relation: GraphEdge["relation"]): GraphEdge =>
    ({ id: `${source}-${target}`, source, target, relation }) as GraphEdge;
  const change = (id: string, kind: NodeChange["kind"], thread: number | null = null): NodeChange => ({
    id,
    kind,
    thread,
    change: "edited",
    before: "was",
    after: "is",
  });
  const graph = {
    nodes: [node("pt_a", "point", 2), node("pt_b", "point", 3), node("ev_1", "evidence"), node("gap_1", "gap")],
    edges: [edge("ev_1", "pt_a", "supports"), edge("gap_1", "pt_b", "supports")],
  };

  it("puts a piece of support under the point it supports, because the server gives it no thread", () => {
    const groups = groupChanges([change("ev_1", "evidence")], graph);
    expect(groups.map((g) => g.thread)).toEqual([2]);
    expect(groups[0]?.changes.map((c) => c.id)).toEqual(["ev_1"]);
  });

  it("keeps the thread a change already has, and orders the groups by thread with the unplaced last", () => {
    const groups = groupChanges(
      [change("gone", "evidence"), change("pt_b", "point", 3), change("ev_1", "evidence"), change("pt_a", "point", 2)],
      graph,
    );
    expect(groups.map((g) => g.thread)).toEqual([2, 3, null]);
    expect(groups[0]?.changes.map((c) => c.id)).toEqual(["ev_1", "pt_a"]);
    expect(groups[2]?.changes.map((c) => c.id)).toEqual(["gone"]);
  });

  it("leaves a piece that is not in the current graph where the server left it", () => {
    expect(groupChanges([change("removed_ev", "evidence")], graph).map((g) => g.thread)).toEqual([null]);
  });
});
