import { DOC_COPY } from "../copy";
import type { ChecklistItem } from "../state/mapSelectors";
import { RequirementMark } from "./RequirementChip";

// What the posting asks for, above the first paragraph of a cover letter: each requirement with its state
// in words and in shape (filled, dashed, empty), and where it is answered.
export function RequirementChecklist({ items }: { items: ChecklistItem[] }) {
  if (items.length === 0) return null;
  return (
    <section className="wg-checklist" aria-label={DOC_COPY.checklist}>
      <h2 className="wg-checklist-title">{DOC_COPY.checklist}</h2>
      <ul className="wg-checklist-items">
        {items.map((item) => (
          <li key={item.id} className="wg-checklist-item" data-wg-requirement={item.id} data-status={item.status}>
            <RequirementMark status={item.status} />
            <span className="wg-checklist-text">{item.text}</span>
            <span className="wg-checklist-line">{item.line}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
