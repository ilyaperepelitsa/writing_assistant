import type { NodeStyle } from "@writing-assistant/contracts";
import { useEffect, useRef, useState } from "react";
import { STYLE_COPY } from "../copy";
import { errorText } from "../lib/codes";
import { SENTENCES, SUPPORT, WORDS } from "../lib/style";
import { nodeStyle, RESET_STYLE } from "../state/styling";
import { useBoard } from "./BoardContext";
import { Popover } from "./Popover";
import { RangeStepper } from "./RangeStepper";

type Props = { id: string; /** The button's words: "1 to 4 sentences". */ summary: string };

const NOTE_LIMIT = 400;

/** The panel's body. It starts from the node's own style and keeps it, so quick presses never read a stale view. */
function StylePanel({ id, close }: { id: string; close: () => void }) {
  const { view, actions, ui } = useBoard();
  const shown = nodeStyle(view, id);
  const start = actions.pendingStyle(id) ?? view.graph.nodes.find((n) => n.id === id)?.style ?? RESET_STYLE;
  const [own, setOwn] = useState<NodeStyle>({ ...RESET_STYLE, ...start });
  const latest = useRef(own);
  const unsent = useRef(false);
  latest.current = own;

  const send = (next: NodeStyle) => {
    latest.current = next;
    setOwn(next);
    unsent.current = false;
    void actions.setNodeStyle(id, next);
  };

  // A note is sent when the writer leaves the field or the panel, not on every key.
  const flush = () => {
    if (unsent.current) {
      unsent.current = false;
      void actions.setNodeStyle(id, latest.current);
    }
  };
  useEffect(() => flush, []); // eslint-disable-line react-hooks/exhaustive-deps

  const failed = ui.error?.at === id && ui.error.code !== "role_not_allowed" ? ui.error : null;
  const range = (own_: NodeStyle["sentences"], fallback: { min: number; max: number }) => own_ ?? fallback;

  return (
    <div className="wg-style">
      <RangeStepper
        label={shown.paragraph ? STYLE_COPY.paragraphLength : STYLE_COPY.sentencesFor}
        unit={STYLE_COPY.sentences}
        range={range(own.sentences, shown.sentences.range)}
        bounds={SENTENCES}
        inherited={own.sentences === null}
        onChange={(next) => send({ ...latest.current, sentences: next })}
      />
      <RangeStepper
        label={STYLE_COPY.words}
        unit={STYLE_COPY.wordsUnit}
        range={range(own.words_per_sentence, shown.words.range)}
        bounds={WORDS}
        inherited={own.words_per_sentence === null}
        onChange={(next) => send({ ...latest.current, words_per_sentence: next })}
      />
      <RangeStepper
        label={STYLE_COPY.support}
        unit={STYLE_COPY.pieces}
        range={range(own.support, shown.support.range)}
        bounds={SUPPORT}
        inherited={own.support === null}
        onChange={(next) => send({ ...latest.current, support: next })}
      />
      <label className="wg-style-note">
        <span>{STYLE_COPY.note}</span>
        <textarea
          rows={2}
          maxLength={NOTE_LIMIT}
          value={own.note}
          placeholder={STYLE_COPY.notePlaceholder}
          onChange={(event) => {
            unsent.current = true;
            const next = { ...latest.current, note: event.target.value };
            latest.current = next;
            setOwn(next);
          }}
          onBlur={flush}
        />
      </label>
      {failed && (
        <p className="wg-popover-error" role="alert">
          {errorText(failed.code)}
        </p>
      )}
      <button
        type="button"
        className="wg-button wg-style-reset"
        disabled={
          own.note === "" && !own.sentences && !own.words_per_sentence && !own.support && !own.emphasis
        }
        onClick={() => {
          send({ ...RESET_STYLE });
          close();
        }}
      >
        {STYLE_COPY.reset}
      </button>
    </div>
  );
}

// How long this node's paragraph is, how long its sentences are, how much support it wants, and a
// note for the writer: the values the document sets, until the node sets its own (5.6).
export function StylePopover({ id, summary }: Props) {
  return (
    <Popover
      title={STYLE_COPY.heading}
      label={`${STYLE_COPY.heading}: ${summary}`}
      dataId={`style:${id}`}
      button={summary}
    >
      {(close) => <StylePanel id={id} close={close} />}
    </Popover>
  );
}
