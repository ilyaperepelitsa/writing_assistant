import { Quote, User } from "lucide-react";
import { useState } from "react";
import { NAMES, REMOVE_SUPPORT_LINE } from "../copy";
import { sentencesForNode, type SpineEvidence } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { ConfirmInline } from "./ConfirmInline";
import { InlineEditor } from "./InlineEditor";
import { moveItems, moveUnderItems, RowMenu } from "./RowMenu";
import { onSurface } from "./surface";

type Props = {
  chip: SpineEvidence;
  /** The ids of the pieces beside it, in order, for "Move up" and "Move down". */
  siblings: string[];
};

// A piece of support: the writer's wording, and under it one line saying where it is from.
// A suggestion is the same piece, drawn dashed until it is confirmed.
export function EvidenceChip({ chip, siblings }: Props) {
  const { view, actions, ui, rows, remember } = useBoard();
  const [confirming, setConfirming] = useState(false);
  const suggestion = chip.kind === "suggestion";
  const busy = ui.busy === chip.id;
  const written = sentencesForNode(view, chip.id).length > 0;
  const traced = ui.node === chip.id;

  return (
    <div
      className={suggestion ? "wg-chip wg-socket" : "wg-chip"}
      data-wg-chip={chip.id}
      data-parked={chip.parked || undefined}
      data-busy={busy || undefined}
      data-traceable={written || undefined}
      data-traced={traced || undefined}
      onClick={(event) => {
        if (!written || !onSurface(event)) return;
        if (traced) actions.select(null);
        else actions.traceNode(chip.id);
      }}
    >
      <span className="wg-chip-icon" aria-hidden="true">
        {chip.basis === "quoted" ? <Quote size={16} /> : <User size={16} />}
      </span>
      <InlineEditor
        id={chip.id}
        text={chip.text}
        label={NAMES.support}
        saving={chip.unsent}
        onSave={(raw) => void actions.edit(chip.id, raw)}
      />
      {!confirming && !suggestion && (
        <RowMenu
          id={chip.id}
          label={`${NAMES.moreActions}: ${chip.text}`}
          items={[
            ...(written ? [{ label: NAMES.showInDraft, onSelect: () => void actions.traceNode(chip.id) }] : []),
            ...moveItems(siblings, chip.id, actions),
            ...moveUnderItems(rows, chip.id, actions),
            { label: NAMES.remove, onSelect: () => setConfirming(true) },
          ]}
        />
      )}
      <p className="wg-chip-from">{chip.from}</p>
      {chip.note !== null && <p className="wg-chip-from">{chip.note}</p>}
      {suggestion && !confirming && (
        <div className="wg-chip-actions">
          <button
            type="button"
            className="wg-button"
            onClick={() => {
              remember(chip.id);
              void actions.confirm(chip.id);
            }}
          >
            {NAMES.confirm}
          </button>
          <button type="button" className="wg-button" onClick={() => setConfirming(true)}>
            {NAMES.remove}
          </button>
        </div>
      )}
      {confirming && (
        <ConfirmInline
          question={REMOVE_SUPPORT_LINE}
          onKeep={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void actions.remove(chip.id);
          }}
        />
      )}
    </div>
  );
}
