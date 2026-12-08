import { X } from "lucide-react";
import { NAMES, TRACE_COPY } from "../copy";
import { threadColour, type SentenceTrace } from "../state/selectors";

type Props = { trace: SentenceTrace; onClose: () => void; onGo: (gapId: string) => void };

// Where one sentence came from, drawn from the board alone: the point it says, what backs it, and
// each quote in its source with the words set apart. The thread's colour is the only colour here.
export function TracePanel({ trace, onClose, onGo }: Props) {
  const colour = threadColour(trace.node?.thread ?? null);
  return (
    <section
      className="wg-trace"
      data-wg-trace={trace.sentenceId}
      aria-label={NAMES.trace}
      style={{ "--wg-row-colour": colour } as React.CSSProperties}
    >
      <header className="wg-trace-head">
        <h2 className="wg-trace-title">{NAMES.trace}</h2>
        <button type="button" className="wg-button wg-trace-close" aria-label={NAMES.closeTrace} onClick={onClose}>
          <X size={16} aria-hidden="true" />
          {NAMES.closeTrace}
        </button>
      </header>
      <blockquote className="wg-trace-sentence">
        {trace.sentence}
        <span className="wg-trace-where">{trace.paragraph}</span>
      </blockquote>
      {trace.note !== null && <p className="wg-trace-note">{trace.note}</p>}
      {trace.node && (
        <div className="wg-trace-block">
          <p className="wg-trace-label">{TRACE_COPY.point}</p>
          <p className="wg-trace-point">{trace.node.text}</p>
        </div>
      )}
      {trace.evidence.length > 0 && (
        <div className="wg-trace-block">
          <p className="wg-trace-label">{TRACE_COPY.evidence}</p>
          <ul className="wg-trace-list">
            {trace.evidence.map((item) => (
              <li key={item.id} className="wg-trace-evidence" data-wg-trace-evidence={item.id}>
                <p className="wg-trace-text">{item.text}</p>
                {item.note !== null && <p className="wg-trace-from">{item.note}</p>}
                {item.quote && (
                  <>
                    <p className="wg-trace-quote">
                      {item.quote.before}
                      <mark className="wg-quoted" data-active>
                        {item.quote.exact}
                      </mark>
                      {item.quote.after}
                    </p>
                    <p className="wg-trace-from">{TRACE_COPY.quoteFrom(item.quote.sourceLabel)}</p>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {trace.requirements.length > 0 && (
        <div className="wg-trace-block">
          <p className="wg-trace-label">{TRACE_COPY.requirements}</p>
          <ul className="wg-trace-list">
            {trace.requirements.map((item) => (
              <li key={item.id} className="wg-trace-evidence" data-wg-trace-requirement={item.id}>
                <p className="wg-trace-text">{item.text}</p>
                {item.quote && (
                  <>
                    <p className="wg-trace-quote">
                      {item.quote.before}
                      <mark className="wg-quoted" data-active>
                        {item.quote.exact}
                      </mark>
                      {item.quote.after}
                    </p>
                    <p className="wg-trace-from">{TRACE_COPY.quoteFrom(item.quote.sourceLabel)}</p>
                  </>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {trace.gaps.length > 0 && (
        <div className="wg-trace-block">
          <p className="wg-trace-label">{TRACE_COPY.missing}</p>
          <ul className="wg-trace-list">
            {trace.gaps.map((question, i) => (
              <li key={trace.gapIds[i]} className="wg-trace-gap">
                <p className="wg-trace-text">{question}</p>
                <button type="button" className="wg-button" onClick={() => onGo(trace.gapIds[i])}>
                  {TRACE_COPY.goToGap}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
