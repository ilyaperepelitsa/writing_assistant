import type { SupportCount } from "@writing-assistant/contracts";
import { askMarks, askWords, marksAreDanger, supportLabel, supportMarks, type Mark } from "./marks";

function MarkShape({ kind }: { kind: Mark }) {
  return (
    <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false">
      <circle className={`wg-mark-${kind}`} cx="5" cy="5" r="4.25" />
    </svg>
  );
}

export function SupportMap({ support }: { support: SupportCount }) {
  const danger = marksAreDanger(support);
  return (
    <span className="wg-marks" role="img" aria-label={supportLabel(support)} data-danger={danger || undefined}>
      {supportMarks(support).map((kind, i) => (
        <MarkShape key={i} kind={kind} />
      ))}
    </span>
  );
}

/** The ask has no pieces: a dashed ring for each detail still missing. */
export function AskMarks({ open }: { open: number }) {
  return (
    <span className="wg-marks" role="img" aria-label={askWords(open) || "nothing missing"}>
      {askMarks(open).map((kind, i) => (
        <MarkShape key={i} kind={kind} />
      ))}
    </span>
  );
}
