import { DOC_COPY, NAMES } from "../copy";
import { threadColour, threadTint, type DraftRow, type SpineEntry } from "../state/selectors";
import { Sentence } from "./Sentence";
import { ReceiptStrip } from "./ReceiptStrip";

type Props = {
  row: DraftRow;
  /** The board's row for the point this paragraph was written from; none for the greeting and the sign-off. */
  entry: SpineEntry | null;
  label: string;
  /** The [n] to show after a sentence, by sentence id. */
  after: ReadonlyMap<string, number[]>;
  selected: string | null;
  lit: ReadonlySet<string> | null;
  onSelect: (id: string) => void;
  onGo: (gapId: string) => void;
};

// One paragraph of the draft as prose: every sentence a button, a small [n] after each one a quote backs, and
// the receipts under it. A paragraph not written yet shows its point's words in its place.
export function DocumentParagraph({ row, entry, label, after, selected, lit, onSelect, onGo }: Props) {
  const note = row.kind === "new" ? NAMES.notWritten : row.state === "out_of_date" ? NAMES.outOfDate : null;
  return (
    <article
      className="wg-docpara"
      data-wg-paragraph={row.id}
      data-state={row.state}
      data-fixed={row.fixed || undefined}
      data-new={row.kind === "new" || undefined}
      aria-label={row.label}
      style={
        { "--wg-row-colour": threadColour(row.thread), "--wg-row-tint": threadTint(row.thread) } as React.CSSProperties
      }
    >
      <p className="wg-docpara-text" data-wg-text={row.id}>
        {row.kind === "new"
          ? row.text
          : row.pieces.map((piece) =>
              piece.kind === "space" ? (
                piece.text
              ) : (
                <span key={piece.sentence.id} className="wg-docsentence">
                  <Sentence
                    sentence={piece.sentence}
                    selected={selected === piece.sentence.id || (lit?.has(piece.sentence.id) ?? false)}
                    onSelect={onSelect}
                    onGo={onGo}
                  />
                  {(after.get(piece.sentence.id) ?? []).map((n) => (
                    <button
                      key={n}
                      type="button"
                      className="wg-ref"
                      data-wg-ref={n}
                      aria-label={DOC_COPY.reference(n)}
                      onClick={() => onSelect(piece.sentence.id)}
                    >
                      <sup>{`[${n}]`}</sup>
                    </button>
                  ))}
                </span>
              ),
            )}
      </p>
      <p className="wg-docpara-note" data-state={row.state}>
        {note !== null && (
          <>
            {row.state === "out_of_date" && (
              <span className="wg-dot" role="img" aria-label={NAMES.changedSinceDraft} title={NAMES.changedSinceDraft} />
            )}
            {note}
          </>
        )}
      </p>
      {entry ? (
        <ReceiptStrip entry={entry} label={label} />
      ) : (
        !row.fixed && <p className="wg-docpara-note">{DOC_COPY.noPoint}</p>
      )}
    </article>
  );
}
