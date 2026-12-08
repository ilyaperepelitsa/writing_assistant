import type { GraphSummary } from "@writing-assistant/contracts";
import { History } from "lucide-react";
import { HISTORY_COPY, NAMES } from "../copy";
import type { Actions } from "../state/actions";
import type { Pane, State } from "../state/reducer";
import { readerLine } from "../state/selectors";
import { HelpSheet } from "./HelpSheet";
import { ModeSwitch } from "./ModeSwitch";
import { StyleSheet } from "./StyleSheet";
import { UpdateButton } from "./UpdateButton";

type Props = {
  summary: GraphSummary;
  ui: State["ui"];
  actions: Actions;
  onPane: (pane: Pane) => void;
};

// The document's name and who it is for, Sources, the one primary button, and (when only one pane
// fits) the switch between the structure and the draft. Style opens the document's own settings.
export function TopBar({ summary, ui, actions, onPane }: Props) {
  const { pane } = ui;
  const sources = ui.sources || ui.selected !== null;
  return (
    <header className="wg-topbar">
      <div className="wg-topbar-name">
        <h1 className="wg-topbar-title">{summary.title}</h1>
        <p className="wg-topbar-reader">{readerLine(summary.doc_type, summary.reader)}</p>
      </div>
      <ModeSwitch mode={ui.mode} onMode={actions.setMode} />
      <div className="wg-topbar-tools">
        <button
          type="button"
          className="wg-button"
          aria-pressed={sources}
          onClick={() => {
            actions.select(null);
            actions.showSources(!sources);
          }}
        >
          {NAMES.sources}
        </button>
        <button
          type="button"
          className="wg-button wg-history-button"
          data-wg-history-button
          aria-pressed={ui.history !== null}
          onClick={() => (ui.history !== null ? actions.closeHistory() : void actions.openHistory())}
        >
          <History size={16} aria-hidden="true" />
          {HISTORY_COPY.button}
        </button>
        <StyleSheet />
        <HelpSheet />
        <UpdateButton draft={summary.draft} writing={ui.writing} onPress={() => void actions.updateDraft()} />
      </div>
      <div className="wg-switch" role="group" aria-label={`${NAMES.structure} / ${NAMES.draft}`}>
        {(["structure", "draft"] as const).map((name) => (
          <button
            key={name}
            type="button"
            className="wg-button wg-switch-button"
            aria-pressed={pane === name}
            onClick={() => onPane(name)}
          >
            {name === "structure" ? NAMES.structure : NAMES.draft}
          </button>
        ))}
      </div>
    </header>
  );
}
