import { useEffect, useMemo, useState } from "react";
import type { BoardView } from "@writing-assistant/contracts";
import { rhythm } from "./rhythm";

type Props = {
  view: BoardView;
  selected: string | null;
  onSelect: (sentenceId: string) => void;
};

const STRIP_HEIGHT = 44;

/** The sentence a bar stands for, found in the draft pane, to be marked while the pointer or the keyboard is on its bar. */
function peek(sentenceId: string | null, on: boolean): void {
  if (sentenceId === null) return;
  for (const el of document.querySelectorAll(`[data-wg-sentence="${CSS.escape(sentenceId)}"]`)) {
    if (on) el.setAttribute("data-peek", "");
    else el.removeAttribute("data-peek");
  }
}

// One bar for each sentence of the body, as tall as the sentence is long (5.9). The strip is one
// control: Tab reaches it, the left and right arrows move along the bars, Enter selects the
// sentence the bar stands for. Pointing at a bar marks its sentence in the draft; clicking selects it.
export function RhythmStrip({ view, selected, onSelect }: Props) {
  const strip = useMemo(() => rhythm(view), [view]);
  const [active, setActive] = useState(0);
  const [focused, setFocused] = useState(false);
  const [hover, setHover] = useState<string | null>(null);

  const count = strip.bars.length;
  const at = Math.min(active, Math.max(0, count - 1));
  const marked = hover ?? (focused ? (strip.bars[at]?.sentenceId ?? null) : null);

  useEffect(() => {
    peek(marked, true);
    return () => peek(marked, false);
  }, [marked]);

  if (count === 0) return null;

  const groups: { paragraphId: string; bars: typeof strip.bars }[] = [];
  for (const bar of strip.bars) {
    const last = groups[groups.length - 1];
    if (last && last.paragraphId === bar.paragraphId) last.bars.push(bar);
    else groups.push({ paragraphId: bar.paragraphId, bars: [bar] });
  }

  return (
    <div className="wg-rhythm">
      <div
        className="wg-rhythm-strip"
        role="listbox"
        tabIndex={0}
        aria-label={strip.label}
        aria-orientation="horizontal"
        aria-activedescendant={`wg-rhythm-${strip.bars[at]!.sentenceId}`}
        style={{ height: STRIP_HEIGHT }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={(event) => {
          if (event.key === "ArrowRight") {
            event.preventDefault();
            setActive(Math.min(count - 1, at + 1));
          } else if (event.key === "ArrowLeft") {
            event.preventDefault();
            setActive(Math.max(0, at - 1));
          } else if (event.key === "Home") {
            event.preventDefault();
            setActive(0);
          } else if (event.key === "End") {
            event.preventDefault();
            setActive(count - 1);
          } else if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onSelect(strip.bars[at]!.sentenceId);
          }
        }}
      >
        {groups.map((group) => {
          const band = strip.bands.find((b) => b.paragraphId === group.paragraphId)!;
          return (
            <span key={group.paragraphId} className="wg-rhythm-group" data-wg-rhythm-group={group.paragraphId}>
              <span
                className="wg-rhythm-band"
                aria-hidden="true"
                style={{ bottom: `${band.start * STRIP_HEIGHT}px`, height: `${(band.end - band.start) * STRIP_HEIGHT}px` }}
              />
              {group.bars.map((bar) => (
                <span
                  key={bar.sentenceId}
                  id={`wg-rhythm-${bar.sentenceId}`}
                  role="option"
                  aria-selected={selected === bar.sentenceId}
                  aria-label={`${bar.words} ${bar.words === 1 ? "word" : "words"}${bar.hollow ? ", outside the allowed range" : ""}`}
                  className="wg-rhythm-slot"
                  data-wg-rhythm-bar={bar.sentenceId}
                  data-hollow={bar.hollow || undefined}
                  data-selected={selected === bar.sentenceId || undefined}
                  data-active={(focused && strip.bars[at]!.sentenceId === bar.sentenceId) || undefined}
                  onPointerEnter={() => setHover(bar.sentenceId)}
                  onPointerLeave={() => setHover(null)}
                  onClick={() => {
                    setActive(strip.bars.findIndex((b) => b.sentenceId === bar.sentenceId));
                    onSelect(bar.sentenceId);
                  }}
                >
                  <span className="wg-rhythm-bar" style={{ height: `${bar.height * STRIP_HEIGHT}px` }} />
                </span>
              ))}
            </span>
          );
        })}
      </div>
      <p className="wg-rhythm-words">{strip.words}</p>
    </div>
  );
}
