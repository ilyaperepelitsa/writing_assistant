import type { GraphSummary } from "@writing-assistant/contracts";
import { NAMES } from "../copy";
import { findingsLine } from "../lib/findings";
import { supportWords, marksAreDanger, askWords } from "../viz/marks";
import { cardAction, readerLine, threadColour, type CardAction } from "../state/selectors";
import { AskMarks, SupportMap } from "../viz/SupportMap";
import { LengthBar } from "../viz/LengthBarView";

const SECOND_ACTION: Record<CardAction, string> = {
  copy: NAMES.copyDraft,
  update: NAMES.updateDraft,
  write: NAMES.writeDraft,
};

type Props = {
  summary: GraphSummary;
  /** The sentence for the live region: a notice or an error. */
  message: { text: string; error: boolean } | null;
  onOpenEditor: () => void;
  onSecondary: (action: CardAction) => void;
};

// The inline card: the whole graph at a glance, drawn from the summary alone. No editing, no
// scrolling, two actions.
export function InlineCard({ summary, message, onOpenEditor, onSecondary }: Props) {
  const action = cardAction(summary.draft);
  return (
    <section className="wg-card" aria-labelledby="wg-card-title">
      <h1 className="wg-card-title" id="wg-card-title">
        {summary.title}
      </h1>
      <p className="wg-card-reader">{readerLine(summary.doc_type, summary.reader)}</p>
      <p className="wg-card-main">{summary.main_point}</p>

      <ol className="wg-rows" role="list">
        {summary.points.map((point, index) => (
          <li
            className="wg-row"
            key={point.id}
            style={{ "--wg-row-colour": threadColour(point.thread) } as React.CSSProperties}
          >
            <span className="wg-rail wg-row-rail" aria-hidden="true" />
            <span className="wg-row-number">{point.thread ?? index + 1}</span>
            <span className="wg-row-text">{point.text}</span>
            <SupportMap support={point.support} />
            <span className="wg-row-words" data-danger={marksAreDanger(point.support) || undefined}>
              {supportWords(point.support)}
            </span>
          </li>
        ))}
        <li className="wg-row wg-row-ask">
          <span className="wg-row-label">{NAMES.ask}</span>
          <span className="wg-row-text">{summary.ask.text}</span>
          <AskMarks open={summary.ask.open} />
          <span className="wg-row-words">{askWords(summary.ask.open)}</span>
        </li>
      </ol>

      <LengthBar words={summary.draft.words} planned={null} target={summary.draft.target} />

      <p className="wg-findings">{findingsLine(summary.findings.by_code)}</p>

      <div className="wg-actions">
        <button type="button" className="wg-button wg-button-primary" onClick={onOpenEditor}>
          {NAMES.openEditor}
        </button>
        <button type="button" className="wg-button" onClick={() => onSecondary(action)}>
          {SECOND_ACTION[action]}
        </button>
      </div>

      <p className="wg-live" role="status" data-error={message?.error || undefined}>
        {message?.text ?? ""}
      </p>
    </section>
  );
}
