import { useEffect, useRef, useState } from "react";
import { NAMES } from "../copy";
import { useBoard } from "./BoardContext";
import { Counter, FieldError, fieldErrorId, useAutoGrow, useFieldError } from "./field";

type Props = {
  /** The node's id: the key for focus, for an error at this edit, and for kept text. */
  id: string;
  text: string;
  /** What the field is called to someone who cannot see it. */
  label: string;
  /** The words shown are the writer's, and the server has not answered yet. */
  saving?: boolean;
  /** Marks the primary text of a row, so arrow keys can move between rows. */
  rowText?: boolean;
  onSave: (raw: string) => void;
  /** Open as a field at once (the map opens it on a double click); `onClose` tells it was left. */
  startEditing?: boolean;
  onClose?: () => void;
};

// Text that turns into an auto-growing field on click. Enter saves, Escape cancels, leaving the
// field saves (5.7). Words the server did not take come back here, so they can be fixed.
export function InlineEditor({
  id,
  text,
  label,
  saving = false,
  rowText = false,
  onSave,
  startEditing = false,
  onClose,
}: Props) {
  const { ui, remember } = useBoard();
  const kept = ui.unsent.find((entry) => entry.id === id);
  const [editing, setEditing] = useState(kept !== undefined || startEditing);
  const [value, setValue] = useState(kept?.text ?? text);
  const field = useRef<HTMLTextAreaElement>(null);
  const settled = useRef(false);
  const message = useFieldError(id);

  useEffect(() => {
    if (!kept) return;
    settled.current = false;
    setValue(kept.text);
    setEditing(true);
  }, [kept]);

  useEffect(() => {
    const el = field.current;
    if (!editing || !el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, [editing]);

  useAutoGrow(field, value, editing);

  const begin = () => {
    settled.current = false;
    setValue(text);
    setEditing(true);
    remember(id);
  };

  const finish = (save: boolean) => {
    if (settled.current) return;
    settled.current = true;
    setEditing(false);
    remember(id);
    if (save) onSave(value);
    onClose?.();
  };

  return (
    <div className="wg-node-text" data-saving={saving || undefined}>
      {editing ? (
        <>
          <textarea
            ref={field}
            className="wg-field"
            rows={1}
            value={value}
            aria-label={label}
            aria-invalid={message !== null || undefined}
            aria-describedby={message !== null ? fieldErrorId(id) : undefined}
            onChange={(event) => setValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                finish(true);
              } else if (event.key === "Escape") {
                event.preventDefault();
                finish(false);
              }
            }}
            // Leaving an empty field puts back what was there; Enter on an empty field says why not.
            onBlur={() => finish(value.trim() !== "")}
          />
          <Counter length={value.length} />
        </>
      ) : (
        <button
          type="button"
          className="wg-text"
          data-wg-focus={id}
          data-wg-row-text={rowText ? id : undefined}
          aria-label={`${label}: ${text}`}
          onClick={begin}
        >
          {text}
          {saving && <span className="wg-saving">{NAMES.saving}</span>}
        </button>
      )}
      <FieldError at={id} />
    </div>
  );
}
