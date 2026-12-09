import type { GraphSummary } from "@writing-assistant/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { announce, listenForNews, LOOK_EVERY_MS, LOOK_GAP_MS, watchForChanges } from "./freshness";

function page(visibility: "visible" | "hidden" = "visible") {
  return {
    win: new EventTarget(),
    doc: Object.assign(new EventTarget(), { visibilityState: visibility }),
    root: new EventTarget(),
  };
}

describe("when an open editor looks for changes made elsewhere", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("looks when the frame gets focus, comes back into view, or the pointer comes back, at most once per gap", () => {
    const look = vi.fn();
    const p = page();
    const stop = watchForChanges(look, p);
    p.win.dispatchEvent(new Event("focus"));
    p.root.dispatchEvent(new Event("pointerenter"));
    expect(look).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(LOOK_GAP_MS);
    p.doc.dispatchEvent(new Event("visibilitychange"));
    expect(look).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(LOOK_GAP_MS);
    p.root.dispatchEvent(new Event("pointerenter"));
    expect(look).toHaveBeenCalledTimes(3);
    stop();
  });

  it("looks on a timer while it can be seen, and not while it is hidden", () => {
    const look = vi.fn();
    const p = page();
    const stop = watchForChanges(look, p);
    vi.advanceTimersByTime(LOOK_EVERY_MS);
    expect(look).toHaveBeenCalledTimes(1);
    p.doc.visibilityState = "hidden";
    p.doc.dispatchEvent(new Event("visibilitychange"));
    vi.advanceTimersByTime(LOOK_EVERY_MS * 3);
    expect(look).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops looking once stopped", () => {
    const look = vi.fn();
    const p = page();
    watchForChanges(look, p)();
    p.win.dispatchEvent(new Event("focus"));
    vi.advanceTimersByTime(LOOK_EVERY_MS * 2);
    expect(look).not.toHaveBeenCalled();
  });
});

describe("a card that opens tells the editors already open (4.6)", () => {
  const summary = (session_id: string, version: number) => ({ session_id, version }) as GraphSummary;

  it("hands its summary to the editors of the same graph, and to no other", async () => {
    const news = vi.fn();
    const stop = listenForNews(() => "s1", news);
    announce(summary("s2", 9));
    announce(summary("s1", 7));
    await vi.waitFor(() => expect(news).toHaveBeenCalledTimes(1));
    expect(news).toHaveBeenCalledWith(summary("s1", 7));
    stop();
  });
});
