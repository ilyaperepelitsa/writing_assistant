import { MessageSquare, Plus, Quote } from "lucide-react";
import { useState } from "react";
import { NAMES } from "../copy";
import { supportKey } from "../state/actions";
import type { SpineGap } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { NewText } from "./NewText";

/** A detail the draft needs and the writer has not given: its label, its question, a field. */
export function GapSocket({ gap }: { gap: SpineGap }) {
  const { actions, ui, remember } = useBoard();
  const busy = ui.busy === gap.id;
  return (
    <div className="wg-socket" data-wg-gap={gap.id} data-busy={busy || undefined}>
      <p className="wg-socket-label">{gap.label}</p>
      <p className="wg-socket-question">{gap.question}</p>
      <NewText
        id={gap.id}
        label={`${gap.label}: ${gap.question}`}
        onSubmit={(raw) => {
          remember(gap.id);
          void actions.fillGap(gap.id, raw);
        }}
      />
      {busy && <p className="wg-saving">{NAMES.saving}</p>}
    </div>
  );
}

/** "+ Add support": a dashed button that turns into a field. */
export function AddSupport({ pointId, bare }: { pointId: string; bare: boolean }) {
  const { view, actions, ui, remember } = useBoard();
  const key = supportKey(pointId);
  const kept = ui.unsent.some((entry) => entry.id === key);
  const [open, setOpen] = useState(false);
  const busy = ui.busy === key;

  return (
    <div className="wg-socket" data-wg-add-support={pointId} data-busy={busy || undefined}>
      {bare && <p className="wg-socket-question">{NAMES.nothingBacks}</p>}
      {open || kept ? (
        <NewText
          id={key}
          label={`${NAMES.addSupport}`}
          autoFocus
          onCancel={() => setOpen(false)}
          onSubmit={(raw) => {
            remember(key);
            setOpen(false);
            void actions.addSupport(pointId, raw);
          }}
        />
      ) : (
        <button
          type="button"
          className="wg-button wg-socket-button"
          data-wg-focus={key}
          onClick={() => setOpen(true)}
        >
          <Plus size={16} aria-hidden="true" />
          {NAMES.addSupport}
        </button>
      )}
      {!open && !kept && view.graph.sources.length > 0 && (
        <button
          type="button"
          className="wg-button wg-socket-button"
          data-wg-quote={pointId}
          aria-pressed={ui.quoting === pointId}
          disabled={ui.busy !== null && ui.busy !== key}
          onClick={() => {
            remember(key);
            // Words already selected in a source back this point at once; otherwise the drawer opens
            // to choose them.
            if (ui.passage) void actions.addQuote(pointId, ui.passage);
            else actions.quoteFor(ui.quoting === pointId ? null : pointId);
          }}
        >
          <Quote size={16} aria-hidden="true" />
          {NAMES.quoteFromSource}
        </button>
      )}
      {bare && !open && !kept && (
        <button
          type="button"
          className="wg-button wg-socket-button"
          data-wg-ask-support={pointId}
          disabled={ui.busy !== null}
          onClick={() => void actions.askToFindSupport(pointId)}
        >
          <MessageSquare size={16} aria-hidden="true" />
          {NAMES.askToFindSupport}
        </button>
      )}
      {busy && <p className="wg-saving">{NAMES.saving}</p>}
    </div>
  );
}
