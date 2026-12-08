import { useContext, useState } from "react";
import { STYLE_COPY } from "../copy";
import { errorText } from "../lib/codes";
import { SENTENCES, SUPPORT, TARGET, WORDS } from "../lib/style";
import { STYLE_SHEET } from "../state/actions";
import { type DocumentStyle, documentChanges, documentStyle } from "../state/styling";
import { BoardContext, useBoard } from "./BoardContext";
import { Popover } from "./Popover";
import { RangeStepper } from "./RangeStepper";

const SHEET = STYLE_COPY.sheet;

function Panel({ close }: { close: () => void }) {
  const { view, actions, ui } = useBoard();
  const [start] = useState(() => documentStyle(view));
  const [draft, setDraft] = useState<DocumentStyle>(start);
  const [applying, setApplying] = useState(false);
  const changed = documentChanges(start, draft);
  const dirty = Object.keys(changed).length > 0;
  const failed = ui.error?.at === STYLE_SHEET ? ui.error : null;
  const set = <K extends keyof DocumentStyle>(key: K, value: DocumentStyle[K]) =>
    setDraft((was) => ({ ...was, [key]: value }));

  return (
    <form
      className="wg-style wg-sheet"
      onSubmit={async (event) => {
        event.preventDefault();
        setApplying(true);
        const ok = await actions.setDocStyle(changed);
        setApplying(false);
        if (ok) close();
      }}
    >
      <label className="wg-sheet-field">
        <span className="wg-sheet-label">{SHEET.brief}</span>
        <textarea
          rows={3}
          maxLength={1200}
          value={draft.brief}
          placeholder={SHEET.briefPlaceholder}
          onChange={(event) => set("brief", event.target.value)}
        />
      </label>
      <RangeStepper
        label={SHEET.length}
        unit={STYLE_COPY.wordsUnit}
        range={draft.target_words}
        bounds={TARGET}
        onChange={(next) => set("target_words", next)}
      />
      <RangeStepper
        label={SHEET.paragraphLength}
        unit={STYLE_COPY.sentences}
        range={draft.sentences_per_paragraph}
        bounds={SENTENCES}
        onChange={(next) => set("sentences_per_paragraph", next)}
      />
      <RangeStepper
        label={SHEET.words}
        unit={STYLE_COPY.wordsUnit}
        range={draft.words_per_sentence}
        bounds={WORDS}
        onChange={(next) => set("words_per_sentence", next)}
      />
      <RangeStepper
        label={SHEET.support}
        unit={STYLE_COPY.pieces}
        range={draft.support_per_point}
        bounds={SUPPORT}
        onChange={(next) => set("support_per_point", next)}
      />
      <label className="wg-sheet-field">
        <span className="wg-sheet-label">{SHEET.greeting}</span>
        <input
          type="text"
          maxLength={80}
          value={draft.greeting}
          onChange={(event) => set("greeting", event.target.value)}
        />
      </label>
      <label className="wg-sheet-field">
        <span className="wg-sheet-label">{SHEET.signOff}</span>
        <textarea
          rows={2}
          maxLength={120}
          value={draft.sign_off}
          onChange={(event) => set("sign_off", event.target.value)}
        />
      </label>
      {failed && (
        <p className="wg-popover-error" role="alert">
          {errorText(failed.code)}
        </p>
      )}
      <p className="wg-sheet-hint">{SHEET.hint}</p>
      <div className="wg-sheet-actions">
        <button type="button" className="wg-button" onClick={close}>
          {SHEET.cancel}
        </button>
        <button type="submit" className="wg-button wg-button-primary" disabled={!dirty || applying}>
          {SHEET.apply}
        </button>
      </div>
    </form>
  );
}

// The document's own style, in one place: how it should sound, how long it runs, how long its
// paragraphs and sentences are, how much backs a point, and the greeting and sign-off (5.6).
export function StyleSheet() {
  const ready = useContext(BoardContext) !== null;
  return (
    <Popover
      disabled={!ready}
      title={SHEET.heading}
      button={SHEET.heading}
      className="wg-button"
      panelClass="wg-popover-tall"
      align="end"
      dataId="style-sheet"
    >
      {(close) => <Panel close={close} />}
    </Popover>
  );
}
