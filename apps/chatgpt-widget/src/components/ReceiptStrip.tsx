import { DOC_COPY, NAMES } from "../copy";
import type { SpineEntry } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { EvidenceChip } from "./EvidenceChip";
import { GapSocket } from "./GapSocket";
import { InlineEditor } from "./InlineEditor";

// What a paragraph rests on, under it in the quieter type: its point's words (changed in place), the support
// that backs it and the details still missing. The same pieces as a row of the board, so every edit
// goes through the same actions. The main point and the ask have the points as children, but each point is
// a paragraph of its own with its own strip: only a point's own sub-points are shown inside its strip.
export function ReceiptStrip({ entry, label }: { entry: SpineEntry; label: string }) {
  const { actions } = useBoard();
  const chips = entry.children.filter((c) => c.kind === "evidence").map((c) => c.id);
  return (
    <div className="wg-receipt" role="group" aria-label={`${DOC_COPY.receipts}: ${label}`}>
      <InlineEditor
        id={entry.id}
        text={entry.text}
        label={label}
        saving={entry.unsent}
        onSave={(raw) => void actions.edit(entry.id, raw)}
      />
      <div className="wg-receipt-items">
        {entry.children.map((child) => {
          if (child.kind === "gap") return <GapSocket key={child.id} gap={child} />;
          if (child.kind === "point") {
            if (entry.kind !== "point") return null;
            return <ReceiptStrip key={child.id} entry={child.entry} label={`${label}, ${NAMES.point.toLowerCase()}`} />;
          }
          return <EvidenceChip key={child.id} chip={child} siblings={chips} />;
        })}
      </div>
    </div>
  );
}
