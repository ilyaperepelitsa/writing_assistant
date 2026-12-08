import { useEffect, useMemo } from "react";
import { DOC_COPY, NAMES } from "../copy";
import { checklist, entryOf, paragraphOwner, quoteNumbers, type QuoteNumber } from "../state/mapSelectors";
import { draftRows, sentencesForNode } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { DocumentParagraph } from "./DocumentParagraph";
import { RequirementChecklist } from "./RequirementChecklist";
import { SourceList } from "./SourceList";

type Props = { onGo: (gapId: string) => void };

// The draft as one centred column, the way it will be read: prose with a small [n] after each sentence a quote
// backs, what each paragraph rests on under it, and the numbered quotes at the end. The same view and the same
// actions as the board; only the way it is laid out differs (8.3).
export function DocumentView({ onGo }: Props) {
  const { view, actions, ui, rows } = useBoard();
  const draftParagraphs = useMemo(() => draftRows(view, ui.changed), [view, ui.changed]);
  const numbers = useMemo(() => quoteNumbers(view), [view]);
  const items = useMemo(() => checklist(view), [view]);
  const lit = useMemo(
    () => (ui.node === null ? null : new Set(sentencesForNode(view, ui.node).map((s) => s.id))),
    [view, ui.node],
  );

  // A node picked elsewhere is brought into view: its paragraph's receipt, or its sentence.
  useEffect(() => {
    if (ui.node === null) return;
    const first = sentencesForNode(view, ui.node)[0];
    const target =
      document.querySelector<HTMLElement>(`[data-wg-focus="${CSS.escape(ui.node)}"]`) ??
      (first ? document.querySelector<HTMLElement>(`[data-wg-sentence="${CSS.escape(first.id)}"]`) : null);
    target?.scrollIntoView({ block: "center" });
    // Only a new pick scrolls.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ui.node]);

  const open = (entry: QuoteNumber) => {
    const sentence = entry.sentenceIds[0];
    if (sentence) actions.select(sentence);
  };

  let placed = 0;
  return (
    <section className="wg-document" aria-label={DOC_COPY.label} aria-busy={ui.writing || undefined}>
      <div className="wg-document-tools">
        <button
          type="button"
          className="wg-button"
          data-wg-copy-sources
          aria-disabled={view.draft === null || undefined}
          onClick={() => {
            if (view.draft !== null) void actions.copyWithSources();
          }}
        >
          {NAMES.copyWithSources}
        </button>
      </div>
      <RequirementChecklist items={items} />
      {view.draft === null ? (
        <p className="wg-empty">{NAMES.noDraft}</p>
      ) : (
        draftParagraphs.map((row) => {
          const owner = paragraphOwner(view, row.id);
          const entry = owner === null ? null : entryOf(rows, owner);
          const label =
            entry?.kind === "main_point"
              ? NAMES.mainPoint
              : entry?.kind === "ask"
                ? NAMES.ask
                : entry?.kind === "point"
                  ? `${NAMES.point} ${++placed}`
                  : row.label;
          return (
            <DocumentParagraph
              key={row.id}
              row={row}
              entry={entry}
              label={label}
              after={numbers.after}
              selected={ui.selected}
              lit={lit}
              onSelect={actions.select}
              onGo={onGo}
            />
          );
        })
      )}
      <SourceList numbers={numbers.list} onOpen={open} />
    </section>
  );
}
