import type { DiffRun } from "../lib/diff";

// The words the last update replaced in one paragraph (5.8): the old ones struck through in the
// quiet ink, the new ones underlined. Neither is only a colour, so they read in print and in a
// screen reader, which announces a deletion and an insertion.
export function DiffView({ runs }: { runs: DiffRun[] }) {
  return (
    <>
      {runs.map((run, i) =>
        run.kind === "removed" ? (
          <del key={i} className="wg-diff-removed" data-wg-diff="removed">
            {run.text}
          </del>
        ) : run.kind === "added" ? (
          <ins key={i} className="wg-diff-added" data-wg-diff="added">
            {run.text}
          </ins>
        ) : (
          run.text
        ),
      )}
    </>
  );
}
