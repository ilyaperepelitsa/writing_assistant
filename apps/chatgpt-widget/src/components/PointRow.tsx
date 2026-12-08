import { useState } from "react";
import { NAMES, removePointLine, ROLE_COPY } from "../copy";
import { moveChange, sentencesForNode, threadColour, type SpineEntry } from "../state/selectors";
import { marksAreDanger, supportWords } from "../viz/marks";
import { SupportMap } from "../viz/SupportMap";
import { useBoard } from "./BoardContext";
import { ConfirmInline } from "./ConfirmInline";
import { EvidenceChip } from "./EvidenceChip";
import { AddSupport, GapSocket } from "./GapSocket";
import { Gutter } from "./Gutter";
import { InlineEditor } from "./InlineEditor";
import { RequirementLane } from "./RequirementRow";
import { moveItems, RowMenu } from "./RowMenu";
import { onSurface } from "./surface";

type Props = {
  entry: SpineEntry;
  /** The ids of the points beside it, in order. */
  siblings: string[];
  /** The text of the position it holds: "Point 2". */
  label: string;
  /** A point under a point: no gutter, no thread rail of its own. */
  nested?: boolean;
};

// One point and what backs it. The row is a grid of its own so the rail runs its whole height.
export function PointRow({ entry, siblings, label, nested = false }: Props) {
  const { view, actions, ui, rows } = useBoard();
  const [confirming, setConfirming] = useState(false);
  const pieces = entry.children.filter((c) => c.kind === "evidence" || c.kind === "suggestion");
  const chips = pieces.map((c) => c.id);
  const busy = ui.busy === entry.id;
  const written = sentencesForNode(view, entry.id).length > 0;
  const traced = ui.node === entry.id;
  const answersPicked = ui.requirement !== null && entry.requirements.some((r) => r.id === ui.requirement);

  const moveBy = (event: React.KeyboardEvent) => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    const target = event.target as HTMLElement;
    if (target.dataset.wgRowText !== entry.id) return;
    event.preventDefault();
    const change = moveChange(siblings, entry.id, event.key === "ArrowUp" ? "up" : "down");
    if (change) void actions.move(change);
  };

  return (
    <li
      className="wg-spine-row"
      data-wg-point={entry.id}
      data-parked={entry.parked || undefined}
      data-busy={busy || undefined}
      data-nested={nested || undefined}
      data-answers={answersPicked || undefined}
      data-traceable={written || undefined}
      data-traced={traced || undefined}
      onClick={(event) => {
        if (!written || !onSurface(event)) return;
        if (traced) actions.select(null);
        else actions.traceNode(entry.id);
      }}
      style={{ "--wg-row-colour": threadColour(entry.thread) } as React.CSSProperties}
      onKeyDown={moveBy}
    >
      <span className="wg-rail" aria-hidden="true" />
      {nested ? <span className="wg-gutter" /> : <Gutter entry={entry} />}
      {!nested && rows.lane && entry.requirements.length > 0 && (
        <RequirementLane requirements={entry.requirements} />
      )}
      <div className="wg-say">
        {nested && entry.requirements.length > 0 && (
          <RequirementLane requirements={entry.requirements} inline />
        )}
        <div className="wg-say-text">
          <InlineEditor
            id={entry.id}
            text={entry.text}
            label={label}
            saving={entry.unsent}
            rowText
            onSave={(raw) => void actions.edit(entry.id, raw)}
          />
          {!confirming && (
            <RowMenu
              id={entry.id}
              label={`${NAMES.moreActions}: ${entry.text}`}
              items={[
                ...(written ? [{ label: NAMES.showInDraft, onSelect: () => void actions.traceNode(entry.id) }] : []),
                ...moveItems(siblings, entry.id, actions),
                ...(nested
                  ? [
                      {
                        label: NAMES.makeTopLevel,
                        onSelect: () => void actions.move({ op: "move", id: entry.id, to: rows.main.id }),
                      },
                    ]
                  : []),
                entry.parked
                  ? { label: NAMES.putBack, onSelect: () => void actions.setRole(entry.id, "auto") }
                  : { label: ROLE_COPY.omit.label, onSelect: () => void actions.setRole(entry.id, "omit") },
                { label: NAMES.remove, onSelect: () => setConfirming(true) },
              ]}
            />
          )}
        </div>
        {confirming && (
          <ConfirmInline
            question={removePointLine(pieces.length)}
            onKeep={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false);
              void actions.remove(entry.id);
            }}
          />
        )}
        {entry.support && (
          <p className="wg-support" data-danger={marksAreDanger(entry.support) || undefined}>
            <SupportMap support={entry.support} />
            <span>{supportWords(entry.support)}</span>
          </p>
        )}
      </div>
      <div className="wg-because">
        {entry.children.map((child) => {
          if (child.kind === "gap") return <GapSocket key={child.id} gap={child} />;
          if (child.kind === "point") {
            return (
              <ol className="wg-subpoints" key={child.id}>
                <PointRow
                  entry={child.entry}
                  siblings={entry.children.filter((c) => c.kind === "point").map((c) => c.id)}
                  label={`${label}, sub-point`}
                  nested
                />
              </ol>
            );
          }
          return <EvidenceChip key={child.id} chip={child} siblings={chips} />;
        })}
        <AddSupport pointId={entry.id} bare={entry.status === "bare"} />
      </div>
    </li>
  );
}
