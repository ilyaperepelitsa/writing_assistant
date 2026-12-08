import type { BoardView } from "@writing-assistant/contracts";
import { useMemo } from "react";
import { NAMES } from "../copy";
import { draftRows, plannedWords } from "../state/selectors";
import { LengthBar } from "../viz/LengthBarView";
import { RhythmStrip } from "../viz/RhythmStrip";
import { useBoard } from "./BoardContext";
import { DraftParagraph } from "./DraftParagraph";

type Props = { view: BoardView; onGo: (gapId: string) => void };

// The draft beside the structure. Each sentence selects itself and shows where it came from; a
// click on empty space lets go. The header reserves a line for what it has to say (the order
// changed), so the paragraphs below never move when that line comes and goes.
export function DraftPane({ view, onGo }: Props) {
  const { actions, ui } = useBoard();
  const { draft, summary } = view;
  const rows = useMemo(() => draftRows(view, ui.changed), [view, ui.changed]);
  const anyDiff = rows.some((row) => row.kind === "paragraph" && row.diff !== null);
  const anyAdded = rows.some(
    (row) => row.kind === "paragraph" && row.sentences.some((s) => s.parts.some((part) => part.kind === "added")),
  );
  const status = [
    view.draft_status.overall === "reordered" ? NAMES.orderChanged : "",
    ui.showChanges && !anyDiff ? NAMES.nothingChanged : "",
    ui.showAdded && !anyAdded ? NAMES.noAddedWords : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <section className="wg-draft-pane" aria-label={NAMES.draft} aria-busy={ui.writing || undefined}>
      <div className="wg-draft-head" data-wg-draft-head>
        <LengthBar words={summary.draft.words} planned={plannedWords(view)} target={summary.draft.target} />
        <RhythmStrip view={view} selected={ui.selected} onSelect={actions.select} />
        <div className="wg-draft-tools">
          <button
            type="button"
            className="wg-button"
            aria-pressed={ui.showChanges}
            aria-disabled={draft === null || undefined}
            onClick={() => {
              if (draft !== null) actions.show("changes", !ui.showChanges);
            }}
          >
            {NAMES.showChanges}
          </button>
          <button
            type="button"
            className="wg-button"
            aria-pressed={ui.showAdded}
            aria-disabled={draft === null || undefined}
            onClick={() => {
              if (draft !== null) actions.show("added", !ui.showAdded);
            }}
          >
            {NAMES.showAdded}
          </button>
          <button
            type="button"
            className="wg-button"
            aria-disabled={draft === null || undefined}
            onClick={() => {
              if (draft !== null) void actions.copyDraft();
            }}
          >
            {NAMES.copyDraft}
          </button>
        </div>
        <p className="wg-draft-status" role="status">
          {status}
        </p>
      </div>
      <div
        className="wg-draft-body"
        data-writing={ui.writing || undefined}
        onClick={(event) => {
          if (!(event.target as HTMLElement).closest(".wg-sentence, .wg-pill")) actions.select(null);
        }}
      >
        {draft === null ? (
          <p className="wg-empty">{NAMES.noDraft}</p>
        ) : (
          rows.map((row) => (
            <DraftParagraph
              key={row.id}
              row={row}
              selected={ui.selected}
              onSelect={actions.select}
              onGo={onGo}
              showChanges={ui.showChanges}
              showAdded={ui.showAdded}
            />
          ))
        )}
      </div>
    </section>
  );
}
