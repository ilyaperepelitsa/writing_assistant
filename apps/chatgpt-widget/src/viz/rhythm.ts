import type { BoardView, IntRange } from "@writing-assistant/contracts";
import { plural } from "../copy";

// The rhythm strip (5.9): one bar for each sentence of the body, as tall as the sentence is long.
// A bar inside the words-per-sentence band the style asks for is solid; one outside it is
// hollow. The greeting and the sign-off are fixed lines and have no bars.
export type RhythmBar = {
  sentenceId: string;
  paragraphId: string;
  words: number;
  /** Outside the band its own paragraph is allowed. */
  hollow: boolean;
  /** The first bar of its paragraph: the strip leaves a wider gap before it. */
  first: boolean;
  /** words / scaleMax, 0 to 1. */
  height: number;
  band: IntRange;
};

export type Rhythm = {
  bars: RhythmBar[];
  scaleMax: number;
  /** The band each paragraph is drawn against, 0 to 1 of the scale; one entry per paragraph. */
  bands: { paragraphId: string; start: number; end: number; band: IntRange }[];
  /** "8 sentences, 6 to 15 words", or what is out of the band. Empty when there is no draft. */
  words: string;
  /** The same, for a screen reader, with the band. */
  label: string;
};

const FIXED: string[] = ["greeting", "sign_off"];

export function rhythm(view: BoardView): Rhythm {
  const draft = view.draft;
  if (!draft) return { bars: [], scaleMax: 0, bands: [], words: "", label: "" };

  const styleBand = view.graph.style.words_per_sentence;
  const bandOf = new Map(view.outline.paragraphs.map((p) => [p.id, p.words_per_sentence]));

  const raw: Omit<RhythmBar, "height">[] = [];
  for (const paragraph of draft.paragraphs) {
    if (FIXED.includes(paragraph.role)) continue;
    const band = bandOf.get(paragraph.id) ?? styleBand;
    paragraph.sentences.forEach((sentence, index) => {
      raw.push({
        sentenceId: sentence.id,
        paragraphId: paragraph.id,
        words: sentence.words,
        hollow: sentence.words < band.min || sentence.words > band.max,
        first: index === 0,
        band,
      });
    });
  }
  if (raw.length === 0) return { bars: [], scaleMax: 0, bands: [], words: "", label: "" };

  const longest = Math.max(...raw.map((bar) => bar.words));
  const allowed = Math.max(...raw.map((bar) => bar.band.max));
  const scaleMax = Math.max(allowed + 4, longest);
  const bars = raw.map((bar) => ({ ...bar, height: bar.words / scaleMax }));

  const seen = new Set<string>();
  const bands: Rhythm["bands"] = [];
  for (const bar of bars) {
    if (seen.has(bar.paragraphId)) continue;
    seen.add(bar.paragraphId);
    bands.push({
      paragraphId: bar.paragraphId,
      start: bar.band.min / scaleMax,
      end: bar.band.max / scaleMax,
      band: bar.band,
    });
  }

  const same = bars.every((bar) => bar.band.min === bars[0]?.band.min && bar.band.max === bars[0]?.band.max);
  const first = bars[0]?.band;
  const sentences = plural(bars.length, "sentence", "sentences");
  const lengths = bars.map((bar) => bar.words);
  const shortest = Math.min(...lengths);
  const longestWords = Math.max(...lengths);

  const long = bars.filter((bar) => bar.words > bar.band.max);
  const short = bars.filter((bar) => bar.words < bar.band.min);
  const limit = (list: RhythmBar[], pick: "max" | "min") =>
    list.every((bar) => bar.band[pick] === list[0]?.band[pick]) ? list[0]?.band[pick] : null;

  let words: string;
  if (long.length === 0 && short.length === 0) {
    words =
      shortest === longestWords
        ? `${sentences}, ${shortest} words each`
        : `${sentences}, ${shortest} to ${longestWords} words`;
  } else {
    const parts = [`${sentences}.`];
    if (long.length > 0) {
      const max = limit(long, "max");
      parts.push(
        `${long.length} ${long.length === 1 ? "is" : "are"} longer than ${max === null ? "its paragraph allows" : `${max} words`}.`,
      );
    }
    if (short.length > 0) {
      const min = limit(short, "min");
      parts.push(
        `${short.length} ${short.length === 1 ? "is" : "are"} shorter than ${min === null ? "its paragraph allows" : `${min} words`}.`,
      );
    }
    words = parts.join(" ");
  }

  const allowedText = same && first ? ` Allowed ${first.min} to ${first.max} words.` : "";
  return { bars, scaleMax, bands, words, label: `Sentence lengths. ${words}.${allowedText}`.replace("..", ".") };
}
