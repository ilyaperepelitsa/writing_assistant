import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { threadColour, type SentenceTrace } from "../state/selectors";

type Props = { trace: SentenceTrace | null; panes: React.RefObject<HTMLElement | null>; version: unknown };

type Drawn = { paths: { key: string; d: string }[]; dots: { key: string; x: number; y: number }[] };

const NONE: Drawn = { paths: [], dots: [] };

// How far inside the board's edge the line lands, so it is not hidden by the pane's border.
const INSET = 4;

// A line from the selected sentence to the point it says and on to each piece of evidence that
// backs it, in the thread's colour: the one colour that crosses the two panes. Each end is a dot.
// Drawn only while a sentence is selected, and only where both panes are side by side (the
// stylesheet hides it on a narrow board). It is measured from the page, so it is redone on scroll,
// resize and whenever the board changes.
export function TraceLine({ trace, panes, version }: Props) {
  const [lines, setLines] = useState<Drawn>(NONE);
  const frame = useRef(0);

  const measure = () => {
    const root = panes.current;
    if (!root || !trace || !trace.node) return setLines(NONE);
    const sentence = root.querySelector<HTMLElement>(`[data-wg-sentence="${CSS.escape(trace.sentenceId)}"]`);
    const board = root.querySelector<HTMLElement>(".wg-pane-board");
    const draft = root.querySelector<HTMLElement>(".wg-pane-draft");
    const hit = sentence?.querySelector<HTMLElement>(".wg-sentence-hit");
    if (!hit || !board || !draft) return setLines(NONE);
    const origin = root.getBoundingClientRect();
    const boardBox = board.getBoundingClientRect();
    const from = hit.getClientRects()[0];
    const draftBox = draft.getBoundingClientRect();
    const fromY = from ? from.top + from.height / 2 : 0;
    if (!from || fromY < draftBox.top || fromY > draftBox.bottom) return setLines(NONE);
    // The line leaves from the paragraph's rail, level with the line the sentence begins on, so it
    // never crosses the words. The sentence itself is marked by its tint and its heavier underline.
    const rail = sentence?.closest<HTMLElement>("[data-wg-paragraph]")?.getBoundingClientRect().left ?? from.left;
    const x1 = rail + 1.5 - origin.left;
    const y1 = fromY - origin.top;

    // Where the line lands on an element of the board: its right edge, level with its first line.
    // Null while that is scrolled out of the board's view.
    const anchor = (el: Element | null) => {
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      const y = rect.top + Math.min(rect.height, 32) / 2;
      if (y < boardBox.top || y > boardBox.bottom) return null;
      return { x: Math.min(rect.right, boardBox.right) - INSET - origin.left, y: y - origin.top };
    };
    const row = anchor(
      root.querySelector(
        `[data-wg-point="${CSS.escape(trace.node.id)}"], [data-wg-fixed="${CSS.escape(trace.node.kind)}"]`,
      ),
    );
    const chips = trace.evidence.flatMap((e) => {
      const at = anchor(root.querySelector(`[data-wg-chip="${CSS.escape(e.id)}"]`));
      return at ? [{ key: e.id, ...at }] : [];
    });

    const drawn: Drawn = { paths: [], dots: [{ key: "from", x: x1, y: y1 }] };
    const reach = (key: string, x2: number, y2: number) => {
      const lean = Math.max(24, (x1 - x2) / 2);
      drawn.paths.push({ key, d: `M ${x1} ${y1} C ${x1 - lean} ${y1}, ${x2 + lean} ${y2}, ${x2} ${y2}` });
    };
    // One curve to the point's row and one to each piece of evidence that backs it. Where they
    // land together they lie on one another, which is the truth: the point and its evidence are
    // level on the board.
    if (row) {
      reach("row", row.x, row.y);
      drawn.dots.push({ key: "row", x: row.x, y: row.y });
    }
    for (const chip of chips) {
      reach(chip.key, chip.x, chip.y);
      drawn.dots.push({ key: chip.key, x: chip.x, y: chip.y });
    }
    setLines(drawn);
  };

  // The nodes are drawn before the effect runs, so the layout is settled when it measures.
  useLayoutEffect(measure, [trace, version]);

  useEffect(() => {
    const root = panes.current;
    if (!trace || !root) return;
    const again = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(measure);
    };
    root.addEventListener("scroll", again, true);
    window.addEventListener("resize", again);
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(again);
    observer?.observe(root);
    return () => {
      cancelAnimationFrame(frame.current);
      root.removeEventListener("scroll", again, true);
      window.removeEventListener("resize", again);
      observer?.disconnect();
    };
  }, [trace?.sentenceId, version]);

  if (!trace || lines.paths.length === 0) return null;
  const colour = threadColour(trace.node?.thread ?? null);
  return (
    <svg className="wg-traceline" aria-hidden="true" data-wg-traceline>
      {lines.paths.map((line) => (
        <path key={line.key} d={line.d} fill="none" stroke={colour} strokeWidth={2} />
      ))}
      {lines.dots.map((dot) => (
        <circle key={dot.key} cx={dot.x} cy={dot.y} r={4} fill={colour} />
      ))}
    </svg>
  );
}
