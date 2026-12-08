import type { DocType, GraphSummary } from "@writing-assistant/contracts";
import { DOC_TYPE_NAMES } from "../copy";

export type CardAction = "copy" | "update" | "write";

/** The card's second button: Write draft with no draft, Update draft while it is behind. */
export function cardAction(draft: GraphSummary["draft"]): CardAction {
  if (draft.status === "none") return "write";
  if (draft.status === "out_of_date" || draft.status === "reordered" || draft.out_of_date > 0) {
    return "update";
  }
  return "copy";
}

export function readerLine(docType: DocType, reader: string): string {
  return `${DOC_TYPE_NAMES[docType] ?? "Document"} to ${reader}`;
}

const THREAD_COLOURS = 5;

/** A thread is a number; its colour is one of five, taken in turn. */
export function threadColour(thread: number | null): string {
  if (thread === null) return "transparent";
  return `var(--wg-thread-${((thread - 1) % THREAD_COLOURS) + 1})`;
}
