import { Plus } from "lucide-react";
import { useState } from "react";
import { NAMES, REQUIREMENT_COPY } from "../copy";
import { answerKey } from "../state/actions";
import type { SpineRequirement } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { NewText } from "./NewText";
import { RequirementChip } from "./RequirementChip";

/** "Answers: …" and the requirements a point answers, in the lane beside it. */
export function RequirementLane({
  requirements,
  inline = false,
}: {
  requirements: SpineRequirement[];
  /** Drawn inside "You say" (a sub-point has no lane column), so the label always shows. */
  inline?: boolean;
}) {
  return (
    <div className="wg-lane" data-inline={inline || undefined}>
      <span className="wg-answers">{REQUIREMENT_COPY.answers}</span>
      {requirements.map((requirement) => (
        <RequirementChip key={requirement.id} requirement={requirement} />
      ))}
    </div>
  );
}

/**
 * A requirement no point answers has a row of its own: what it becomes ("Not answered yet"), the
 * requirement in the lane and, in "You say", a socket to add the point that answers it.
 */
export function RequirementRow({ requirement }: { requirement: SpineRequirement }) {
  const { actions, ui, remember } = useBoard();
  const key = answerKey(requirement.id);
  const kept = ui.unsent.some((entry) => entry.id === key);
  const [open, setOpen] = useState(false);
  const busy = ui.busy === key;

  return (
    <li className="wg-spine-row" data-wg-requirement-row={requirement.id} data-busy={busy || undefined}>
      <span className="wg-rail" aria-hidden="true" />
      <div className="wg-gutter">
        <p className="wg-gutter-becomes">{requirement.becomes}</p>
      </div>
      <RequirementLane requirements={[requirement]} />
      <div className="wg-say">
        <div className="wg-socket" data-wg-answer={requirement.id}>
          <p className="wg-socket-question">{REQUIREMENT_COPY.noPoint}</p>
          {open || kept ? (
            <NewText
              id={key}
              label={NAMES.addPoint}
              autoFocus
              onCancel={() => setOpen(false)}
              onSubmit={(raw) => {
                remember(key);
                setOpen(false);
                void actions.addPoint(raw, requirement.id);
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
              {NAMES.addPoint}
            </button>
          )}
          {busy && <p className="wg-saving">{NAMES.saving}</p>}
        </div>
      </div>
    </li>
  );
}
