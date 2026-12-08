import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { HISTORY_COPY } from "../copy";
import { useBoard } from "./BoardContext";
import { CompareView } from "./CompareView";
import { VersionRow } from "./VersionRow";
import { WordsOverTime } from "./WordsOverTime";

// The History drawer (8.4): the length of the draft over its versions, the versions newest first, and for the
// picked one what can be done: compare it with the current one, restore it, or give it a name. Restoring asks
// in place and makes a new version, so nothing is lost; naming is a field in the panel, not a dialog.
export function HistoryPanel() {
  const { view, actions, ui } = useBoard();
  const history = ui.history;
  const panel = useRef<HTMLElement>(null);
  const [draftName, setDraftName] = useState("");
  const read = history?.read ?? null;
  const picked = read?.entries.find((e) => e.seq === history?.selected) ?? null;
  const ask = history?.ask ?? null;

  // The panel takes focus when it opens, so the keyboard is in it.
  useEffect(() => {
    panel.current?.focus();
  }, []);
  // Asking for a name starts from the one it has.
  useEffect(() => {
    if (ask === "name") setDraftName(picked?.label ?? "");
    // Only the moment of asking: a reload of the list must not overwrite what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask, picked?.seq]);

  if (!history) return null;
  const current = read !== null && picked !== null && picked.seq === read.current_seq;
  const close = () => {
    actions.closeHistory();
    requestAnimationFrame(() => document.querySelector<HTMLElement>("[data-wg-history-button]")?.focus());
  };

  return (
    <aside
      className="wg-history"
      data-wg-history
      aria-label={HISTORY_COPY.title}
      tabIndex={-1}
      ref={panel}
      onKeyDown={(event) => {
        // Escape first puts away a question, then the panel (the shell hears it only if nothing did).
        if (event.key === "Escape" && ask !== null) {
          event.preventDefault();
          actions.askHistory(null);
        }
      }}
    >
      <div className="wg-history-head">
        <h2 className="wg-history-title">{HISTORY_COPY.title}</h2>
        <button type="button" className="wg-button wg-icon-button" aria-label={HISTORY_COPY.close} onClick={close}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {read === null ? (
        <p className="wg-empty" role="status">
          {HISTORY_COPY.loading}
        </p>
      ) : read.entries.length === 0 ? (
        <p className="wg-empty">{HISTORY_COPY.empty}</p>
      ) : (
        <div className="wg-history-body">
          <div className="wg-history-side">
            <WordsOverTime
              entries={read.entries}
              currentSeq={read.current_seq}
              target={view.summary.draft.target}
              selected={history.selected}
            />
            <ol className="wg-versions" aria-label={HISTORY_COPY.versions}>
              {read.entries.map((entry) => (
                <VersionRow
                  key={entry.seq}
                  entry={entry}
                  current={entry.seq === read.current_seq}
                  selected={entry.seq === history.selected}
                  onSelect={actions.selectVersion}
                />
              ))}
            </ol>
          </div>
          <div className="wg-history-main">
            {picked === null ? null : (
              <div className="wg-history-actions" data-wg-history-actions>
                {ask === "restore" ? (
                  <div className="wg-confirm" role="group" aria-label={HISTORY_COPY.restoreAsk(picked.seq)}>
                    <p className="wg-confirm-question">{HISTORY_COPY.restoreAsk(picked.seq)}</p>
                    <button
                      type="button"
                      className="wg-button wg-button-primary"
                      disabled={ui.busy !== null}
                      onClick={() => void actions.restoreVersion(picked.seq)}
                    >
                      {HISTORY_COPY.confirmRestore}
                    </button>
                    <button type="button" className="wg-button" onClick={() => actions.askHistory(null)} autoFocus>
                      {HISTORY_COPY.cancel}
                    </button>
                  </div>
                ) : ask === "name" ? (
                  <form
                    className="wg-history-name"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void actions.nameVersion(picked.seq, draftName);
                    }}
                  >
                    <label className="wg-history-name-label">
                      <span>{HISTORY_COPY.nameLabel}</span>
                      <input
                        className="wg-field"
                        type="text"
                        value={draftName}
                        maxLength={40}
                        placeholder={HISTORY_COPY.namePlaceholder}
                        autoFocus
                        onChange={(event) => setDraftName(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Escape") {
                            event.preventDefault();
                            actions.askHistory(null);
                          }
                        }}
                      />
                    </label>
                    <p className="wg-history-hint">{HISTORY_COPY.nameHint}</p>
                  </form>
                ) : (
                  <>
                    {!current && (
                      <button
                        type="button"
                        className="wg-button"
                        data-wg-compare-button
                        disabled={ui.busy !== null}
                        onClick={() => void actions.compareVersion(picked.seq)}
                      >
                        {HISTORY_COPY.compare}
                      </button>
                    )}
                    {!current && (
                      <button type="button" className="wg-button" onClick={() => actions.askHistory("restore")}>
                        {HISTORY_COPY.restore}
                      </button>
                    )}
                    <button type="button" className="wg-button" onClick={() => actions.askHistory("name")}>
                      {HISTORY_COPY.name}
                    </button>
                  </>
                )}
              </div>
            )}
            {history.compare && picked && history.compare.from_seq === picked.seq && (
              <CompareView compare={history.compare} />
            )}
            {picked === null && <p className="wg-history-hint">{HISTORY_COPY.pick}</p>}
          </div>
        </div>
      )}
    </aside>
  );
}
