import type { BoardView } from "@writing-assistant/contracts";
import { NAMES } from "../copy";
import { threadColour } from "../state/selectors";
import { LengthBar } from "../viz/LengthBarView";

// The draft, read only. S14 replaces this with the paragraphs that trace to their rows.
export function DraftPane({ view }: { view: BoardView }) {
  const { draft, summary } = view;
  return (
    <section className="wg-draft-pane" aria-label={NAMES.draft}>
      <div className="wg-draft-head">
        <LengthBar words={summary.draft.words} planned={null} target={summary.draft.target} />
      </div>
      <div className="wg-draft-body">
        {draft === null ? (
          <p className="wg-empty">{NAMES.noDraft}</p>
        ) : (
          draft.paragraphs.map((paragraph) => (
            <p
              className="wg-draft-paragraph"
              key={paragraph.id}
              style={{ "--wg-row-colour": threadColour(paragraph.thread) } as React.CSSProperties}
            >
              {draft.text.slice(paragraph.char_start, paragraph.char_end)}
            </p>
          ))
        )}
      </div>
    </section>
  );
}
