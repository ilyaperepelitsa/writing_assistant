import { CircleDashed } from "lucide-react";
import { NAMES } from "../copy";
import { threadColour, threadTint, type DraftRow } from "../state/selectors";
import { DiffView } from "./DiffView";
import { Sentence } from "./Sentence";

type Props = {
  row: DraftRow;
  selected: string | null;
  /** The sentences of the node clicked on the board: selected too. */
  lit?: ReadonlySet<string> | null;
  onSelect: (id: string) => void;
  onGo: (gapId: string) => void;
  showChanges?: boolean;
  showAdded?: boolean;
};

// One paragraph: its thread's rail, its number, and its sentences. Everything it can say about
// itself (out of date, not written, edited by hand) is a line under the text, in a row reserved
// for it, so the paragraph never moves when the line comes and goes.
export function DraftParagraph({ row, selected, lit = null, onSelect, onGo, showChanges = false, showAdded = false }: Props) {
  const bare = row.kind === "paragraph" && row.sentences.some((s) => s.state === "bare");
  const note = row.kind === "new" ? NAMES.notWritten : row.state === "out_of_date" ? NAMES.outOfDate : null;
  return (
    <article
      className="wg-para"
      data-wg-paragraph={row.id}
      data-state={row.state}
      data-fixed={row.fixed || undefined}
      data-new={row.kind === "new" || undefined}
      data-changed={row.changed || undefined}
      aria-label={row.label}
      style={
        {
          "--wg-row-colour": threadColour(row.thread),
          "--wg-row-tint": threadTint(row.thread),
        } as React.CSSProperties
      }
    >
      <span className="wg-para-number" aria-hidden="true">
        {row.number ?? ""}
      </span>
      <p className="wg-para-text" data-wg-text={row.id}>
        {row.kind === "new" ? (
          row.text
        ) : showChanges && row.diff ? (
          <DiffView runs={row.diff} />
        ) : (
          row.pieces.map((piece) =>
              piece.kind === "space" ? (
                piece.text
              ) : (
                <Sentence
                  key={piece.sentence.id}
                  sentence={piece.sentence}
                  selected={selected === piece.sentence.id || (lit?.has(piece.sentence.id) ?? false)}
                  onSelect={onSelect}
                  onGo={onGo}
                  showAdded={showAdded}
                />
              ),
            )
        )}
      </p>
      <span className="wg-para-margin">
        {bare && (
          <span className="wg-mark" data-wg-bare>
            <CircleDashed size={16} aria-hidden="true" />
            <span className="wg-visually-hidden">{NAMES.unbacked}</span>
          </span>
        )}
      </span>
      <p className="wg-para-note">
        {note}
        {row.manual && <span className="wg-para-hand">{NAMES.editedByHand}</span>}
      </p>
    </article>
  );
}
