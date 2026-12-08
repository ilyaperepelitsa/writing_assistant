import type { RequirementStatus } from "@writing-assistant/contracts";
import { REQUIREMENT_COPY } from "../copy";
import type { SpineRequirement } from "../state/selectors";
import { useBoard } from "./BoardContext";

const MARK: Record<RequirementStatus, "filled" | "dashed" | "thin"> = {
  answered: "filled",
  claimed: "dashed",
  unanswered: "thin",
};

/** The one mark of a requirement: filled when answered, dashed when claimed, empty when not. */
export function RequirementMark({ status }: { status: RequirementStatus }) {
  return (
    <span className="wg-marks wg-req-mark" role="img" aria-label={REQUIREMENT_COPY.state[status]}>
      <svg viewBox="0 0 10 10" aria-hidden="true" focusable="false">
        <circle className={`wg-mark-${MARK[status]}`} cx="5" cy="5" r="4.25" />
      </svg>
    </span>
  );
}

// What the job posting asks for, in the writer's lane: the words, the mark of its state and, under
// them, what it becomes. Clicking it tints the points that answer it; clicking again lets go.
export function RequirementChip({ requirement }: { requirement: SpineRequirement }) {
  const { actions, ui } = useBoard();
  const picked = ui.requirement === requirement.id;
  return (
    <button
      type="button"
      className="wg-req"
      data-wg-requirement={requirement.id}
      data-status={requirement.status}
      aria-pressed={picked}
      title={REQUIREMENT_COPY.selectHint}
      onClick={() => actions.selectRequirement(picked ? null : requirement.id)}
    >
      <RequirementMark status={requirement.status} />
      <span className="wg-req-text">{requirement.text}</span>
      {requirement.status !== "unanswered" && (
        <span className="wg-req-becomes">{requirement.becomes}</span>
      )}
    </button>
  );
}
