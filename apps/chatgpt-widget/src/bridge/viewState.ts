import type { BoardMode } from "@writing-assistant/contracts";
import type { ViewState } from "../state/reducer";

const MODES: BoardMode[] = ["board", "map", "document"];

/** A kept view state is trusted only when it has the shape of one; anything else is dropped. */
export function parseViewState(value: unknown): ViewState | null {
  if (!value || typeof value !== "object") return null;
  const kept = value as Partial<ViewState>;
  if (!MODES.includes(kept.mode as BoardMode)) return null;
  const positions = kept.mapPositions;
  if (!positions || typeof positions !== "object") return null;
  const good = Object.entries(positions).filter(
    ([, at]) => Number.isFinite((at as { x?: number })?.x) && Number.isFinite((at as { y?: number })?.y),
  );
  return { mode: kept.mode as BoardMode, mapPositions: Object.fromEntries(good) };
}

/** The same, from the text the dev page keeps in session storage. */
export function readViewState(text: string | null): ViewState | null {
  if (!text) return null;
  try {
    return parseViewState(JSON.parse(text));
  } catch {
    return null;
  }
}
