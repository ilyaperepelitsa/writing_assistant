import type { SourceUse } from "@writing-assistant/contracts";
import { plural } from "../copy";

const NUMBERED = /^Paragraph (\d+)\b/;

function listed(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

/** "3 quotes, used in paragraphs 2 and 3", or "Not used yet" (8.5). A label with no number is shown as it is. */
export function sourceUseText(use: SourceUse | undefined): string {
  if (!use || use.paragraphs.length === 0) return "Not used yet";
  const numbers = use.paragraphs.map((label) => NUMBERED.exec(label)?.[1]);
  const quotes = plural(use.quotes, "quote", "quotes");
  if (numbers.every((n): n is string => n !== undefined)) {
    return `${quotes}, used in ${numbers.length === 1 ? "paragraph" : "paragraphs"} ${listed(numbers)}`;
  }
  return `${quotes}, used in ${listed(use.paragraphs)}`;
}
