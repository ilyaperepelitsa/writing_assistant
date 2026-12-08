import { DOC_COPY } from "../copy";
import type { QuoteNumber } from "../state/mapSelectors";

type Props = {
  numbers: QuoteNumber[];
  /** A press on an entry: the draft's sentence that rests on it is selected, and the drawer shows the source. */
  onOpen: (entry: QuoteNumber) => void;
};

// The numbered quotes the draft rests on, in the order the draft first uses them: the same numbers as the
// small [n] after a sentence and as "Copy with sources". Words the writer typed are listed too, with no
// source. A suggestion not yet confirmed is not a quote and is not here.
export function SourceList({ numbers, onOpen }: Props) {
  return (
    <section className="wg-sourcelist" aria-label={DOC_COPY.sources}>
      <h2 className="wg-sourcelist-title">{DOC_COPY.sources}</h2>
      {numbers.length === 0 ? (
        <p className="wg-empty">{DOC_COPY.noSources}</p>
      ) : (
        <ol className="wg-sourcelist-items">
          {numbers.map((entry) => (
            <li key={entry.number} className="wg-sourcelist-item" data-wg-quote-number={entry.number}>
              <button type="button" className="wg-sourcelist-open" onClick={() => onOpen(entry)}>
                <span className="wg-sourcelist-number">{`[${entry.number}]`}</span>
                <span className="wg-sourcelist-text">{`“${entry.text}”`}</span>
                <span className="wg-sourcelist-from">{entry.stated ? DOC_COPY.stated : entry.sourceLabel}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
