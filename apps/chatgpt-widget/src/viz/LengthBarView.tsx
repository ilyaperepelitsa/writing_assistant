import type { IntRange } from "@writing-assistant/contracts";
import { lengthBar } from "./lengthBar";

const pct = (fraction: number) => `${fraction * 100}%`;

export function LengthBar(props: { words: number; planned: number | null; target: IntRange }) {
  const bar = lengthBar(props);
  return (
    <div className="wg-length" role="img" aria-label={bar.label}>
      <span className="wg-length-left">{bar.left}</span>
      <span className="wg-length-track">
        <span className="wg-length-band" style={{ left: pct(bar.band.start), width: pct(bar.band.width) }} />
        <span className="wg-length-bar" style={{ width: pct(bar.bar) }} />
        {bar.tick !== null && <span className="wg-length-tick" style={{ left: pct(bar.tick) }} />}
      </span>
      <span className="wg-length-right">{bar.right}</span>
    </div>
  );
}
