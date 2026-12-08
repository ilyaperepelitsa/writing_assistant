import type { MouseEvent } from "react";

/**
 * A press on a row's or a piece's own surface: not on a button, a field or a menu inside it, and
 * not on a piece nested in it (each of those answers for itself).
 */
export function onSurface(event: MouseEvent<HTMLElement>): boolean {
  const target = event.target as HTMLElement;
  if (target.closest("button, textarea, input, a, [role='button'], [role='menu'], [role='dialog']")) return false;
  return target.closest("[data-wg-chip], [data-wg-point]") === event.currentTarget;
}
