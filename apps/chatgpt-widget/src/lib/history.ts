import type { CheckpointSummary, GraphEdge, GraphNode, IntRange, NodeChange } from "@writing-assistant/contracts";
import { plural } from "../copy";

/** Who made a version, in the words the writer would use (8.4). */
export function authorOf(channel: string): string {
  switch (channel) {
    case "board":
      return "You";
    case "model":
      return "ChatGPT";
    case "web":
      return "The web app";
    case "server":
      return "Writing Assistant";
    default:
      return channel;
  }
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");

/** "12:41" for today; "8 Dec, 12:41" for another day, with the year when it is not this one. */
export function whenLabel(at: string, now: Date = new Date()): string {
  const time = new Date(at);
  if (Number.isNaN(time.getTime())) return at;
  const clock = `${two(time.getHours())}:${two(time.getMinutes())}`;
  const sameDay =
    time.getFullYear() === now.getFullYear() && time.getMonth() === now.getMonth() && time.getDate() === now.getDate();
  if (sameDay) return clock;
  const year = time.getFullYear() === now.getFullYear() ? "" : ` ${time.getFullYear()}`;
  return `${time.getDate()} ${MONTHS[time.getMonth()]}${year}, ${clock}`;
}

type Counted = CheckpointSummary & { words: number };

/** The versions that have a draft, oldest first. A version made before a first draft has no words. */
function counted(entries: readonly CheckpointSummary[]): Counted[] {
  return entries.filter((e): e is Counted => e.words !== null).sort((a, b) => a.seq - b.seq);
}

const words = (n: number) => plural(n, "word", "words");

/** What the words-over-time mark says in words, for a reader who cannot see it (8.4, 5.9). */
export function wordsText(entries: readonly CheckpointSummary[], currentSeq: number, target: IntRange): string {
  const series = counted(entries);
  const first = series[0];
  const last = series[series.length - 1];
  if (!first || !last) return "No draft in the history yet.";
  const goal = `target ${target.min} to ${target.max}.`;
  const at = (e: Counted) => (e.seq === currentSeq ? "now" : `at version ${e.seq}`);
  if (first.seq === last.seq) return `${words(first.words)} ${at(first)}; ${goal}`;
  return `${words(first.words)} at version ${first.seq}, ${last.words} ${at(last)}; ${goal}`;
}

export type Dot = { seq: number; words: number; x: number; y: number };
export type ChartShape = { dots: Dot[]; band: { y: number; height: number } };

/**
 * Where the mark's parts go in a box: x by the version's number, y by its words (more is higher), and the
 * target range as a band on the same scale. The scale takes in the dots and the band both, so neither leaves
 * the box. No axes: the ends are labelled by the component.
 */
export function chartShape(
  entries: readonly CheckpointSummary[],
  target: IntRange,
  size: { width: number; height: number; pad: number },
): ChartShape {
  const series = counted(entries);
  const { width, height, pad } = size;
  const values = series.map((e) => e.words);
  const lo = Math.min(target.min, ...values);
  const hi = Math.max(target.max, ...values);
  const span = hi > lo ? hi - lo : 1;
  const room = height - 2 * pad;
  const y = (n: number) => pad + ((hi - n) / span) * room;
  const first = series[0]?.seq ?? 0;
  const last = series[series.length - 1]?.seq ?? 0;
  const x = (seq: number) => (last === first ? width / 2 : pad + ((seq - first) / (last - first)) * (width - 2 * pad));
  return {
    dots: series.map((e) => ({ seq: e.seq, words: e.words, x: x(e.seq), y: y(e.words) })),
    band: { y: y(target.max), height: (target.max - target.min) / span * room },
  };
}

export type ChangeGroup = { thread: number | null; changes: NodeChange[] };

/**
 * The changes to the graph, grouped under the point they belong to and ordered by thread, with the ones that
 * belong to none last. The server gives a thread to a point only; a piece of support (or a gap) is placed by
 * the point it supports in the graph as it is now, and one that is no longer there stays where the server
 * left it.
 */
export function groupChanges(
  changes: readonly NodeChange[],
  graph: { nodes: readonly GraphNode[]; edges: readonly GraphEdge[] },
): ChangeGroup[] {
  const thread = new Map(graph.nodes.filter((n) => n.kind === "point").map((n) => [n.id, n.thread ?? null]));
  const placed = (change: NodeChange): number | null => {
    if (change.thread !== null) return change.thread;
    const link = graph.edges.find((e) => e.source === change.id && e.relation === "supports");
    return link ? (thread.get(link.target) ?? null) : null;
  };
  const groups = new Map<number | null, NodeChange[]>();
  for (const change of changes) {
    const key = placed(change);
    groups.set(key, [...(groups.get(key) ?? []), change]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a - b))
    .map(([key, list]) => ({ thread: key, changes: list }));
}
