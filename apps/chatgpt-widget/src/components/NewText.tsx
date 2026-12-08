import { useEffect, useRef, useState } from "react";
import { useBoard } from "./BoardContext";
import { Counter, FieldError, fieldErrorId, useAutoGrow, useFieldError } from "./field";

type Props = {
  /** The key for an error at this field and for words the server did not take. */
  id: string;
  label: string;
  placeholder?: string;
  onSubmit: (raw: string) => void;
  /** Escape, or leaving the field empty. A field with no way out stays where it is. */
  onCancel?: () => void;
  autoFocus?: boolean;
};

// A field for words that do not exist yet: a new point, new support, the answer to a missing
// detail. Enter sends. The field empties at once and fills again if the server did not take them.
export function NewText({ id, label, placeholder, onSubmit, onCancel, autoFocus = false }: Props) {
  const { ui } = useBoard();
  const kept = ui.unsent.find((entry) => entry.id === id);
  const [value, setValue] = useState(kept?.text ?? "");
  const field = useRef<HTMLTextAreaElement>(null);
  const sent = useRef(false);
  const message = useFieldError(id);

  useEffect(() => {
    if (!kept) return;
    sent.current = false;
    setValue(kept.text);
  }, [kept]);

  useEffect(() => {
    if (autoFocus || kept) field.current?.focus();
  }, [autoFocus, kept]);

  useAutoGrow(field, value, true);

  const submit = () => {
    sent.current = true;
    const raw = value;
    setValue("");
    onSubmit(raw);
  };

  return (
    <div className="wg-new-text">
      <textarea
        ref={field}
        className="wg-field"
        rows={1}
        value={value}
        placeholder={placeholder}
        aria-label={label}
        aria-invalid={message !== null || undefined}
        aria-describedby={message !== null ? fieldErrorId(id) : undefined}
        onChange={(event) => {
          sent.current = false;
          setValue(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.nativeEvent.isComposing) return;
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            submit();
          } else if (event.key === "Escape" && onCancel) {
            event.preventDefault();
            sent.current = true;
            setValue("");
            onCancel();
          }
        }}
        onBlur={() => {
          if (sent.current) return;
          if (value.trim() !== "") submit();
          else onCancel?.();
        }}
      />
      <Counter length={value.length} />
      <FieldError at={id} />
    </div>
  );
}
