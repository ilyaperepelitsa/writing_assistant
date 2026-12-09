import type { GraphSummary } from "@writing-assistant/contracts";

// An open editor learns of changes made elsewhere (by the model in the chat, or by another board) in two ways
// (4.6). A card that opens with a new tool result tells the open editors of the same graph at once, over a
// BroadcastChannel, when the host's frames share one. And the editor looks again itself: when its frame gets
// focus, comes back into view or the pointer comes back over it, and on a slow timer while it can be seen.

/** How often an editor that can be seen looks again on its own. */
export const LOOK_EVERY_MS = 15_000;
/** The least time between two looks, however many reasons there are to look. */
export const LOOK_GAP_MS = 2_000;

const CHANNEL = "writing-assistant/summary";

type Page = {
  win: EventTarget;
  doc: EventTarget & { visibilityState: string };
  /** The frame's root element: the pointer coming back over it fires `pointerenter` there. */
  root: EventTarget;
};

/** Call `look` whenever there is reason to think the graph moved on elsewhere. Returns the stop. */
export function watchForChanges(look: () => void, page: Page): () => void {
  let last = Number.NEGATIVE_INFINITY;
  const maybe = () => {
    if (page.doc.visibilityState === "hidden") return;
    const now = Date.now();
    if (now - last < LOOK_GAP_MS) return;
    last = now;
    look();
  };
  page.win.addEventListener("focus", maybe);
  page.doc.addEventListener("visibilitychange", maybe);
  page.root.addEventListener("pointerenter", maybe);
  const timer = setInterval(maybe, LOOK_EVERY_MS);
  return () => {
    clearInterval(timer);
    page.win.removeEventListener("focus", maybe);
    page.doc.removeEventListener("visibilitychange", maybe);
    page.root.removeEventListener("pointerenter", maybe);
  };
}

type News = { type: "summary"; summary: GraphSummary };

function channel(): BroadcastChannel | null {
  try {
    return typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CHANNEL);
  } catch {
    return null; // a sandbox may refuse it; the editor still looks for itself
  }
}

/** Tell the editors already open that a tool result arrived. Silent where the host's frames cannot hear it. */
export function announce(summary: GraphSummary): void {
  const out = channel();
  if (!out) return;
  try {
    out.postMessage({ type: "summary", summary } satisfies News);
  } catch {
    // Nothing to do: the editors look again on their own.
  } finally {
    out.close();
  }
}

/** Hear the summaries announced for the graph this editor shows. Returns the stop. */
export function listenForNews(sessionId: () => string | null, onNews: (summary: GraphSummary) => void): () => void {
  const inbox = channel();
  if (!inbox) return () => {};
  inbox.onmessage = (event: MessageEvent<News>) => {
    const news = event.data;
    if (news?.type === "summary" && news.summary?.session_id === sessionId()) onNews(news.summary);
  };
  return () => inbox.close();
}
