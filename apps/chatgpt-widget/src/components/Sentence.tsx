import type { DraftPart, SentenceRow } from "../state/selectors";
import { PlaceholderPill } from "./PlaceholderPill";

type Props = {
  sentence: SentenceRow;
  selected: boolean;
  onSelect: (id: string) => void;
  onGo: (gapId: string) => void;
  /** Underline the words the writer added that no part of the graph holds (3.4). */
  showAdded?: boolean;
};

type Run = { kind: "words"; parts: DraftPart[] } | { kind: "pill"; gapId: string; label: string };

// A pill is not part of the sentence's button: a button holds no other control. So the words
// either side of a pill are each a button for the same sentence, and only the first is a tab stop.
function runsOf(parts: DraftPart[]): Run[] {
  const runs: Run[] = [];
  for (const part of parts) {
    if (part.kind === "pill") {
      runs.push({ kind: "pill", gapId: part.gapId, label: part.label });
      continue;
    }
    const last = runs[runs.length - 1];
    if (last?.kind === "words") last.parts.push(part);
    else runs.push({ kind: "words", parts: [part] });
  }
  return runs;
}

// Every sentence of the draft is a button: it selects the sentence, and the trace shows where it
// came from. A span with a button role, not a button element: a real button is drawn as an
// inline block and does not wrap across lines (checked in Chromium), and a target inside a
// line of text is exempt from the 44 px minimum (WCAG 2.5.8).
export function Sentence({ sentence, selected, onSelect, onGo, showAdded = false }: Props) {
  const runs = runsOf(sentence.parts);
  const first = runs.findIndex((run) => run.kind === "words");
  const choose = () => onSelect(sentence.id);
  return (
    <span
      className="wg-sentence"
      data-wg-sentence={sentence.id}
      data-state={sentence.state}
      data-selected={selected || undefined}
    >
      {runs.map((run, i) =>
        run.kind === "pill" ? (
          <PlaceholderPill key={i} gapId={run.gapId} label={run.label} onGo={onGo} />
        ) : (
          <span
            key={i}
            role="button"
            tabIndex={i === first ? 0 : -1}
            className="wg-sentence-hit"
            aria-pressed={selected}
            onClick={choose}
            onKeyDown={(event) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              choose();
            }}
          >
            {run.parts.map((part, j) =>
              part.kind === "link" ? (
                <span key={j} className="wg-link" data-wg-link={part.evidenceId}>
                  {part.text}
                </span>
              ) : part.kind === "added" && showAdded ? (
                <span key={j} className="wg-added" data-wg-added>
                  {part.text}
                </span>
              ) : (
                part.text
              ),
            )}
          </span>
        ),
      )}
    </span>
  );
}
