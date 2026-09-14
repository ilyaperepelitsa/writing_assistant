export type TextSelector = {
  revision_id: string;
  kind: "document" | "paragraph" | "sentence" | "span";
  char_start: number;
  char_end: number;
  exact: string;
  paragraph_id?: string | null;
  sentence_id?: string | null;
  prefix?: string;
  suffix?: string;
};

export type AnchorMatch = {
  start: number;
  end: number;
  confidence: number;
};

export function locateSelector(text: string, selector: TextSelector): AnchorMatch | null {
  if (text.slice(selector.char_start, selector.char_end) === selector.exact) {
    return { start: selector.char_start, end: selector.char_end, confidence: 1 };
  }

  if (selector.exact.length > 0) {
    const first = text.indexOf(selector.exact);
    if (first >= 0 && text.indexOf(selector.exact, first + 1) < 0) {
      return { start: first, end: first + selector.exact.length, confidence: 0.8 };
    }
  }

  const prefix = selector.prefix ?? "";
  const suffix = selector.suffix ?? "";
  if (prefix || suffix) {
    const prefixAt = prefix ? text.indexOf(prefix) : 0;
    if (prefixAt >= 0) {
      const searchFrom = prefixAt + prefix.length;
      const exactAt = text.indexOf(selector.exact, searchFrom);
      if (exactAt >= 0) {
        const after = exactAt + selector.exact.length;
        if (!suffix || text.startsWith(suffix, after)) {
          return { start: exactAt, end: after, confidence: 0.7 };
        }
      }
    }
  }

  return null;
}

export function applyReplacement(text: string, selector: TextSelector, replacement: string): string {
  const match = locateSelector(text, selector);
  if (!match) {
    throw new Error("selector no longer matches the current document revision");
  }
  return `${text.slice(0, match.start)}${replacement}${text.slice(match.end)}`;
}

export function makeSelector(
  text: string,
  revisionId: string,
  start: number,
  end: number,
  kind: TextSelector["kind"],
): TextSelector {
  return {
    revision_id: revisionId,
    kind,
    char_start: start,
    char_end: end,
    exact: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - 32), start),
    suffix: text.slice(end, Math.min(text.length, end + 32)),
  };
}
