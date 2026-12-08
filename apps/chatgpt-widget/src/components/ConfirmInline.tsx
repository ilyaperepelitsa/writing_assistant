import { NAMES } from "../copy";

type Props = { question: string; onConfirm: () => void; onKeep: () => void };

/** Replaces a row's actions in place: one question, "Remove" and "Keep" (5.7). */
export function ConfirmInline({ question, onConfirm, onKeep }: Props) {
  return (
    <div className="wg-confirm" role="group" aria-label={question}>
      <p className="wg-confirm-question">{question}</p>
      <button type="button" className="wg-button wg-button-danger" onClick={onConfirm}>
        {NAMES.remove}
      </button>
      <button type="button" className="wg-button" onClick={onKeep} autoFocus>
        {NAMES.keep}
      </button>
    </div>
  );
}
