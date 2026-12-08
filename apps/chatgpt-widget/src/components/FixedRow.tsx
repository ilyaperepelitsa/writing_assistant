import { askWords } from "../viz/marks";
import { AskMarks } from "../viz/SupportMap";
import type { SpineEntry } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { EvidenceChip } from "./EvidenceChip";
import { GapSocket } from "./GapSocket";
import { Gutter } from "./Gutter";
import { InlineEditor } from "./InlineEditor";

type Props = { entry: SpineEntry; label: string };

// The main point and the ask: every document has one of each, so neither can be removed or
// moved. The ask can have gaps (details the reader needs) and, once they are filled, the
// writer's answers to them.
export function FixedRow({ entry, label }: Props) {
  const { actions, ui } = useBoard();
  const gaps = entry.children.filter((child) => child.kind === "gap");
  const chips = entry.children.flatMap((child) =>
    child.kind === "evidence" || child.kind === "suggestion" ? [child] : [],
  );
  return (
    <li
      className="wg-spine-row"
      data-wg-fixed={entry.kind}
      data-busy={ui.busy === entry.id || undefined}
    >
      <span className="wg-rail" aria-hidden="true" />
      <Gutter entry={entry} />
      <div className="wg-say">
        <div className="wg-say-text">
          <InlineEditor
            id={entry.id}
            text={entry.text}
            label={label}
            saving={entry.unsent}
            rowText
            onSave={(raw) => void actions.edit(entry.id, raw)}
          />
        </div>
        {entry.kind === "ask" && gaps.length > 0 && (
          <p className="wg-support">
            <AskMarks open={gaps.length} />
            <span>{askWords(gaps.length)}</span>
          </p>
        )}
      </div>
      <div className="wg-because">
        {entry.children.map((child) =>
          child.kind === "gap" ? (
            <GapSocket key={child.id} gap={child} />
          ) : child.kind === "point" ? null : (
            <EvidenceChip key={child.id} chip={child} siblings={chips.map((c) => c.id)} />
          ),
        )}
      </div>
    </li>
  );
}
