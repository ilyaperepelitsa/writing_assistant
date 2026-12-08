import type { CheckpointSummary, IntRange } from "@writing-assistant/contracts";
import { HISTORY_COPY } from "../copy";
import { chartShape, wordsText } from "../lib/history";

type Props = {
  entries: readonly CheckpointSummary[];
  currentSeq: number;
  target: IntRange;
  selected: number | null;
};

const WIDTH = 320;
const HEIGHT = 72;
const PAD = 18;

// The length of the draft at each version (8.4, as 5.9 draws it): one dot a version, x by its number, y by its
// words, the target range as a band, the picked version ringed. No axes; the first and the last value are
// written next to their dots, and the sentence under it says the same in words.
export function WordsOverTime({ entries, currentSeq, target, selected }: Props) {
  const { dots, band } = chartShape(entries, target, { width: WIDTH, height: HEIGHT, pad: PAD });
  const text = wordsText(entries, currentSeq, target);
  const first = dots[0];
  const last = dots[dots.length - 1];
  // A label sits above its dot, or under it when the dot is near the top.
  const labelY = (y: number) => (y < PAD + 6 ? y + 16 : y - 9);
  return (
    <figure className="wg-words" data-wg-words aria-label={HISTORY_COPY.chartLabel}>
      {dots.length > 0 && first && last && (
        <svg className="wg-words-mark" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" focusable="false">
          <rect className="wg-words-band" x={1} width={WIDTH - 2} y={band.y} height={Math.max(band.height, 1)} />
          {dots.length > 1 && (
            <polyline className="wg-words-line" points={dots.map((d) => `${d.x},${d.y}`).join(" ")} />
          )}
          {dots.map((d) => (
            <g key={d.seq} data-wg-dot={d.seq} data-selected={d.seq === selected || undefined}>
              {d.seq === selected && <circle className="wg-words-ring" cx={d.x} cy={d.y} r={8} />}
              <circle className="wg-words-dot" data-current={d.seq === currentSeq || undefined} cx={d.x} cy={d.y} r={4} />
            </g>
          ))}
          <text className="wg-words-value" x={first.x} y={labelY(first.y)} textAnchor={dots.length > 1 ? "start" : "middle"}>
            {first.words}
          </text>
          {dots.length > 1 && (
            <text className="wg-words-value" x={last.x} y={labelY(last.y)} textAnchor="end">
              {last.words}
            </text>
          )}
        </svg>
      )}
      <figcaption className="wg-words-text">{text}</figcaption>
    </figure>
  );
}
