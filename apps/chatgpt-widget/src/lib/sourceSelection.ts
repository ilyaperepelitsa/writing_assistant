import { selectedQuote, type SelectedQuote, type SourcePoint } from "./offsets";

// The browser's selection, read as a quote of a source. Each stretch of the source is drawn in an
// element that carries the code point it starts at (`data-wg-base`), so a selection boundary in
// one of them is a point of the whole source. This part needs a DOM; the arithmetic it ends in
// (`selectedQuote`) is tested on its own, and this is looked at in the browser (check-widget).

/** A boundary the browser reports in `box`, as a point of the source. Null outside the stretches. */
function pointIn(box: HTMLElement, node: Node, offset: number): SourcePoint | null {
  const stretch = (el: Element, end: boolean): SourcePoint | null => {
    const base = Number((el as HTMLElement).dataset.wgBase);
    if (!Number.isFinite(base)) return null;
    const text = el.textContent ?? "";
    return { base, text, offset: end ? text.length : 0 };
  };

  if (node.nodeType === Node.TEXT_NODE) {
    const el = node.parentElement?.closest("[data-wg-base]");
    if (!el || !box.contains(el)) return null;
    const base = Number((el as HTMLElement).dataset.wgBase);
    return Number.isFinite(base) ? { base, text: el.textContent ?? "", offset } : null;
  }

  // The boundary sits between the children of an element: before child `offset`, or after the last.
  if (!(node instanceof Element)) return null;
  if (node === box) {
    const kids = [...box.children].filter((c) => c.hasAttribute("data-wg-base"));
    if (kids.length === 0) return null;
    return offset < kids.length ? stretch(kids[offset]!, false) : stretch(kids[kids.length - 1]!, true);
  }
  const el = node.closest("[data-wg-base]");
  if (!el || !box.contains(el)) return null;
  return stretch(el, offset > 0);
}

/** What is selected inside `box`, as a quote of `source`; null when the selection is elsewhere or empty. */
export function quoteSelectedIn(box: HTMLElement, source: string): SelectedQuote | null {
  const selection = box.ownerDocument.getSelection();
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!box.contains(range.startContainer) || !box.contains(range.endContainer)) return null;
  const from = pointIn(box, range.startContainer, range.startOffset);
  const to = pointIn(box, range.endContainer, range.endOffset);
  return from && to ? selectedQuote(source, from, to) : null;
}
