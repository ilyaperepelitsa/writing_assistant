import { Plus } from "lucide-react";
import { useState } from "react";
import { NAMES } from "../copy";
import { errorText } from "../lib/codes";
import type { Spine as SpineRows } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { FixedRow } from "./FixedRow";
import { NewText } from "./NewText";
import { PointRow } from "./PointRow";
import { RequirementRow } from "./RequirementRow";

const FIVE_POINTS = 5;

/** The control at the foot of the spine: add a point, or say why not. */
function AddPoint({ count }: { count: number }) {
  const { actions, ui, remember } = useBoard();
  const kept = ui.unsent.some((entry) => entry.id === "add-point");
  const [open, setOpen] = useState(false);

  if (count >= FIVE_POINTS) {
    return (
      <li className="wg-spine-row wg-spine-add">
        <p className="wg-say wg-limit">{errorText("too_many_threads")}</p>
      </li>
    );
  }
  return (
    <li className="wg-spine-row wg-spine-add">
      <div className="wg-say">
        <div className="wg-socket wg-add-point" data-busy={ui.busy === "add-point" || undefined}>
          {count === 0 && <p className="wg-socket-question">{NAMES.firstReason}</p>}
          {open || kept ? (
            <NewText
              id="add-point"
              label={NAMES.addPoint}
              autoFocus
              onCancel={() => setOpen(false)}
              onSubmit={(raw) => {
                remember("add-point");
                setOpen(false);
                void actions.addPoint(raw);
              }}
            />
          ) : (
            <button
              type="button"
              className="wg-button wg-socket-button"
              data-wg-focus="add-point"
              onClick={() => setOpen(true)}
            >
              <Plus size={16} aria-hidden="true" />
              {NAMES.addPoint}
            </button>
          )}
        </div>
      </div>
    </li>
  );
}

// The board's rows, top to bottom: the main point, its points in order, the ask. Arrow keys
// walk between the rows' text; F2 opens the menu of the row you are on.
export function Spine({ rows }: { rows: SpineRows }) {
  const onKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const id = target.dataset.wgRowText;
    if (!id || event.altKey) return;
    if (event.key === "F2") {
      event.preventDefault();
      target.closest<HTMLElement>(".wg-spine-row")?.querySelector<HTMLElement>("[data-wg-menu]")?.click();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const all = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-wg-row-text]")];
    const next = all[all.indexOf(target) + (event.key === "ArrowDown" ? 1 : -1)];
    if (next) {
      event.preventDefault();
      next.focus();
    }
  };

  const ids = rows.points.map((p) => p.id);
  return (
    <section className="wg-board" aria-label={NAMES.structure} onKeyDown={onKeyDown}>
      <ol className="wg-spine" data-lane={rows.lane !== null || undefined}>
        <li className="wg-spine-head" aria-hidden="true">
          <span className="wg-head-becomes">{NAMES.becomes}</span>
          {rows.lane && <span className="wg-head-lane">{rows.lane.label}</span>}
          <span className="wg-head-say">{NAMES.youSay}</span>
          <span className="wg-head-because">{NAMES.because}</span>
        </li>
        <FixedRow entry={rows.main} label={NAMES.mainPoint} />
        {rows.points.map((point, index) => (
          <PointRow
            key={point.id}
            entry={point}
            siblings={ids}
            label={`${NAMES.point} ${index + 1}`}
          />
        ))}
        {rows.lane?.unanswered.map((requirement) => (
          <RequirementRow key={requirement.id} requirement={requirement} />
        ))}
        <FixedRow entry={rows.ask} label={NAMES.ask} />
        <AddPoint count={rows.points.length} />
      </ol>
    </section>
  );
}
