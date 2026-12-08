import { useLayoutEffect, type RefObject } from "react";
import { fieldCount } from "../copy";
import { errorText } from "../lib/codes";
import { useBoard } from "./BoardContext";

const SHOW_COUNT_FROM = 500;
const LIMIT = 600;

/** A field that is as tall as what is in it. */
export function useAutoGrow(ref: RefObject<HTMLTextAreaElement | null>, value: string, active: boolean) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [ref, value, active]);
}

/** Close to the limit, say how close. */
export function Counter({ length }: { length: number }) {
  if (length < SHOW_COUNT_FROM) return null;
  return (
    <span className="wg-count" data-over={length > LIMIT || undefined}>
      {fieldCount(length)}
    </span>
  );
}

export const fieldErrorId = (at: string) => `wg-error-${at}`;

/** The message for a change the server did not take, shown where the change was made. */
export function useFieldError(at: string): string | null {
  const { ui } = useBoard();
  const error = ui.error;
  // "The graph changed" is about the whole board and is said once, in the banner.
  if (!error || error.at !== at || error.code === "version_conflict") return null;
  return errorText(error.code);
}

export function FieldError({ at }: { at: string }) {
  const message = useFieldError(at);
  if (message === null) return null;
  return (
    <p className="wg-field-error" id={fieldErrorId(at)}>
      {message}
    </p>
  );
}
