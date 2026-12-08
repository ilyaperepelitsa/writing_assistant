import type { HistoryCompare, NodeChange } from "@writing-assistant/contracts";
import { HISTORY_COPY, MAP_COPY } from "../copy";
import { groupChanges, type ChangeGroup } from "../lib/history";
import { threadColour } from "../state/selectors";
import { useBoard } from "./BoardContext";

type Props = { compare: HistoryCompare };

// What differs between a version and the current one (8.4): the paragraphs that changed, in document order, with
// the words taken out struck through and the words put in underlined (as "Show changes" draws them), then the
// changes to the graph under the point they belong to, then the style changes in words.
export function CompareView({ compare }: Props) {
  const { view } = useBoard();
  const changed = compare.paragraphs.filter((p) => p.change !== "unchanged");
  const unchanged = compare.paragraphs.length - changed.length;

  const groups = groupChanges(compare.nodes, view.graph);
  const heading = ({ thread, changes }: ChangeGroup) => {
    if (thread === null) return HISTORY_COPY.elsewhere;
    const point =
      view.graph.nodes.find((n) => n.kind === "point" && n.thread === thread)?.text ??
      changes.find((c) => c.kind === "point")?.before ??
      null;
    return point ?? HISTORY_COPY.goneThread;
  };

  const nothing = changed.length === 0 && compare.nodes.length === 0 && compare.style.length === 0;
  return (
    <section className="wg-compare" data-wg-compare aria-label={HISTORY_COPY.comparing(compare.from_seq)}>
      <p className="wg-compare-summary">{nothing ? HISTORY_COPY.noDifference : compare.summary}</p>

      {changed.length > 0 && (
        <div className="wg-compare-part">
          <h3 className="wg-compare-heading">{HISTORY_COPY.draftHeading}</h3>
          {changed.map((paragraph) => (
            <div key={paragraph.paragraph_id} className="wg-compare-para" data-wg-compare-para={paragraph.label}>
              <p className="wg-compare-label">
                {paragraph.label}, {HISTORY_COPY.change[paragraph.change]}
              </p>
              <p className="wg-compare-text">
                {paragraph.runs.map((run, i) =>
                  run.op === "removed" ? (
                    <del key={i} className="wg-diff-removed" data-wg-diff="removed">
                      {run.text}
                    </del>
                  ) : run.op === "added" ? (
                    <ins key={i} className="wg-diff-added" data-wg-diff="added">
                      {run.text}
                    </ins>
                  ) : (
                    run.text
                  ),
                )}
              </p>
            </div>
          ))}
          {unchanged > 0 && <p className="wg-compare-quiet">{HISTORY_COPY.unchanged(unchanged)}</p>}
        </div>
      )}

      {compare.nodes.length > 0 && (
        <div className="wg-compare-part">
          <h3 className="wg-compare-heading">{HISTORY_COPY.graphHeading}</h3>
          {groups.map((group) => (
            <div
              key={group.thread ?? "none"}
              className="wg-compare-thread"
              data-wg-compare-thread={group.thread ?? "none"}
              style={{ "--wg-row-colour": threadColour(group.thread) } as React.CSSProperties}
            >
              <h4 className="wg-compare-thread-title">{heading(group)}</h4>
              <ul className="wg-compare-nodes">
                {group.changes.map((change) => (
                  <li key={`${change.id}-${change.change}`} className="wg-compare-node">
                    <span className="wg-compare-kind">
                      {MAP_COPY.kind[change.kind]} {HISTORY_COPY.change[change.change]}
                    </span>{" "}
                    {change.before !== null && change.after !== null && change.before !== change.after ? (
                      <>
                        <del className="wg-diff-removed">{change.before}</del>{" "}
                        <ins className="wg-diff-added">{change.after}</ins>
                      </>
                    ) : change.change === "removed" ? (
                      <del className="wg-diff-removed">{change.before}</del>
                    ) : (
                      <span>{change.after ?? change.before}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {compare.style.length > 0 && (
        <div className="wg-compare-part">
          <h3 className="wg-compare-heading">{HISTORY_COPY.styleHeading}</h3>
          <ul className="wg-compare-nodes">
            {compare.style.map((line) => (
              <li key={line} className="wg-compare-node">
                {line}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
