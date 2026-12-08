import { contrastRatio } from "./contrast";

// The host's surface colours may differ from the fallbacks the plan's ratios were computed on
// (05 5.5). The board reads the colours it is actually drawn with and, when a text pair falls
// below 4.5:1, switches its backgrounds to the fallback values.

export type TokenColours = { bg: string; ink3: string; threads: string[] };

const TEXT_MIN = 4.5;

export function needsFallback({ bg, ink3, threads }: TokenColours): boolean {
  return [ink3, ...threads].some((colour) => contrastRatio(colour, bg) < TEXT_MIN);
}

export function rgbToHex([r, g, b]: [number, number, number]): string {
  return `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
}

let canvas: CanvasRenderingContext2D | null | undefined;

/** Any colour the browser can parse (hex, rgb, oklch, a name) as six-digit hex; null if it can't. */
function toHex(value: string): string | null {
  if (canvas === undefined) {
    canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  }
  if (!canvas || value.trim() === "") return null;
  // An unparseable value leaves fillStyle unchanged, so set a sentinel first and compare.
  canvas.fillStyle = "#010203";
  canvas.fillStyle = value;
  const first = canvas.fillStyle;
  canvas.fillStyle = "#040506";
  canvas.fillStyle = value;
  if (first !== canvas.fillStyle) return null;
  canvas.clearRect(0, 0, 1, 1);
  canvas.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
  // A translucent colour has no single contrast ratio; leave the board as the host drew it.
  return a === 255 ? rgbToHex([r!, g!, b!]) : null;
}

/** The colours the board is drawn with right now, or null when any cannot be read. */
export function readTokenColours(root: HTMLElement): TokenColours | null {
  const style = getComputedStyle(root);
  const read = (name: string) => toHex(style.getPropertyValue(name));
  const bg = read("--wg-bg");
  const ink3 = read("--wg-ink-3");
  const threads = [1, 2, 3, 4, 5].map((n) => read(`--wg-thread-${n}`));
  if (bg === null || ink3 === null || threads.some((t) => t === null)) return null;
  return { bg, ink3, threads: threads as string[] };
}
