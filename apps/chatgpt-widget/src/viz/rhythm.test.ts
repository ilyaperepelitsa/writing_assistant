import type { BoardView } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import email from "../state/fixtures/email-board.json";
import letterLong from "../state/fixtures/letter-board-long.json";
import letter from "../state/fixtures/letter-board.json";
import { rhythm } from "./rhythm";

const board = (fixture: unknown) => fixture as unknown as BoardView;

describe("rhythm strip (5.9)", () => {
  it("E1 has one bar for each of its eight sentences, with their word counts, none hollow", () => {
    const strip = rhythm(board(email));
    expect(strip.bars.map((b) => b.words)).toEqual([12, 11, 14, 8, 15, 9, 6, 8]);
    expect(strip.bars.every((b) => !b.hollow)).toBe(true);
  });

  it("E1 reads '8 sentences, 6 to 15 words'", () => {
    expect(rhythm(board(email)).words).toBe("8 sentences, 6 to 15 words");
  });

  it("leaves the greeting and the sign-off without bars", () => {
    const strip = rhythm(board(email));
    expect(strip.bars).toHaveLength(8);
    expect(strip.bars.every((b) => b.paragraphId !== "p_greeting" && b.paragraphId !== "p_signoff")).toBe(true);
  });

  it("C1 has nine sentences and none outside the band", () => {
    const strip = rhythm(board(letter));
    expect(strip.bars.every((b) => !b.hollow)).toBe(true);
  });

  it("C3 draws the fifth bar hollow and says which sentence is too long", () => {
    const strip = rhythm(board(letterLong));
    expect(strip.bars.map((b) => b.words)).toEqual([17, 9, 11, 11, 28, 9, 7, 11, 13]);
    expect(strip.bars.map((b) => b.hollow)).toEqual([false, false, false, false, true, false, false, false, false]);
    expect(strip.words).toBe("9 sentences. 1 is longer than 24 words.");
  });

  it("the scale starts at zero and ends at the larger of the allowed maximum plus 4 and the longest sentence", () => {
    expect(rhythm(board(email)).scaleMax).toBe(28);
    expect(rhythm(board(letterLong)).scaleMax).toBe(28);
    const strip = rhythm(board(email));
    expect(strip.bars[0]?.height).toBeCloseTo(12 / 28);
  });

  it("starts a new group at each paragraph, so the paragraphs are told apart by a gap", () => {
    const strip = rhythm(board(email));
    expect(strip.bars.filter((b) => b.first).map((b) => b.words)).toEqual([12, 11, 15, 6, 8]);
  });

  it("has a text equivalent with the sentences and the band", () => {
    expect(rhythm(board(email)).label).toBe("Sentence lengths. 8 sentences, 6 to 15 words. Allowed 6 to 24 words.");
  });

  it("is empty, and says nothing, when there is no draft", () => {
    const none = { ...board(email), draft: null } as BoardView;
    const strip = rhythm(none);
    expect(strip.bars).toEqual([]);
    expect(strip.words).toBe("");
  });
});
