import type {
  Basis,
  BoardView,
  Change,
  DocType,
  DraftSentence,
  GraphNode,
  GraphSummary,
  IntRange,
  PointStatus,
  SupportCount,
} from "@writing-assistant/contracts";
import { DOC_TYPE_NAMES, EVIDENCE_FROM, plural } from "../copy";
import type { PendingEdit } from "./reducer";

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

// Reading a BoardView. The graph is a flat list of nodes and edges; these functions answer the
// questions the board asks of it. None of them changes anything.

type Graph = BoardView["graph"];

/** Where a node hangs: a gap from the node that needs it, anything else from what it supports. */
function parentId(graph: Graph, node: GraphNode): string | null {
  if (node.kind === "gap") {
    return graph.edges.find((e) => e.relation === "needs" && e.target === node.id)?.source ?? null;
  }
  return graph.edges.find((e) => e.relation === "supports" && e.source === node.id)?.target ?? null;
}

/** The thread (a number) a node belongs to: its own, or that of the point it hangs from. */
export function threadOf(view: BoardView, id: string): number | null {
  const byId = new Map(view.graph.nodes.map((n) => [n.id, n]));
  let node = byId.get(id);
  for (let depth = 0; node && depth < 8; depth += 1) {
    if (node.kind === "point" && node.thread !== null && node.thread !== undefined) {
      return node.thread;
    }
    if (node.kind === "main_point" || node.kind === "ask") return null;
    const parent = parentId(view.graph, node);
    node = parent === null ? undefined : byId.get(parent);
  }
  return null;
}

/** The draft sentences written from a node, or that link it as their evidence, in draft order. */
export function sentencesForNode(view: BoardView, id: string): DraftSentence[] {
  const sentences = view.draft?.paragraphs.flatMap((p) => p.sentences) ?? [];
  return sentences.filter((s) => s.node_id === id || s.links.some((l) => l.evidence_id === id));
}

/** The node a sentence was written from; none for the greeting and the sign-off. */
export function nodeForSentence(view: BoardView, sentenceId: string): string | null {
  for (const paragraph of view.draft?.paragraphs ?? []) {
    const found = paragraph.sentences.find((s) => s.id === sentenceId);
    if (found) return found.node_id ?? null;
  }
  return null;
}

/** "1 to 4 sentences", or the one number when the range is a single value. */
export function lengthLine(range: IntRange): string {
  return range.min === range.max
    ? plural(range.min, "sentence", "sentences")
    : `${range.min} to ${range.max} sentences`;
}

/** Move one place up or down among siblings; none from the ends. */
export function moveChange(
  siblings: string[],
  id: string,
  direction: "up" | "down",
): Extract<Change, { op: "move" }> | null {
  const at = siblings.indexOf(id);
  if (at < 0) return null;
  if (direction === "down") {
    return at === siblings.length - 1 ? null : { op: "move", id, after: siblings[at + 1] };
  }
  if (at === 0) return null;
  return at === 1 ? { op: "move", id, first: true } : { op: "move", id, after: siblings[at - 2] };
}

export type SpineEvidence = {
  kind: "evidence" | "suggestion";
  id: string;
  basis: Basis | null;
  text: string;
  unsent: boolean;
  /** One line that says where it is from. */
  from: string;
  /** A second line when the piece is not written into the draft as it stands. */
  note: string | null;
  parked: boolean;
};
export type SpineGap = { kind: "gap"; id: string; label: string; question: string };
export type SpineSubPoint = { kind: "point"; id: string; entry: SpineEntry };
export type SpineChild = SpineEvidence | SpineGap | SpineSubPoint;

export type SpineEntry = {
  id: string;
  kind: "main_point" | "point" | "ask";
  text: string;
  /** The writer typed these words and the server has not answered yet. */
  unsent: boolean;
  thread: number | null;
  /** What it becomes in the draft: "Paragraph 2 of 5". */
  becomes: string;
  /** How long: "1 to 4 sentences". */
  length: string | null;
  /** Its paragraph has changed since the draft was written. */
  stale: boolean;
  parked: boolean;
  status: PointStatus | null;
  support: SupportCount | null;
  children: SpineChild[];
};

export type Spine = { main: SpineEntry; points: SpineEntry[]; ask: SpineEntry };

/** The board's rows: the main point, its points in order, the ask; each with what hangs from it. */
export function spine(view: BoardView, pending: PendingEdit[]): Spine {
  const { graph } = view;
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const order = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const typed = new Map(pending.map((edit) => [edit.id, edit.text]));
  const outline = new Map(
    view.outline.paragraphs.flatMap((p) => (p.owner_id ? [[p.owner_id, p] as const] : [])),
  );
  const sources = new Map(graph.sources.map((source) => [source.id, source.label]));

  const byPlace = (a: GraphNode, b: GraphNode) =>
    a.position - b.position || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);

  function childrenOf(id: string): GraphNode[] {
    return graph.nodes.filter((n) => parentId(graph, n) === id).sort(byPlace);
  }

  function evidence(node: GraphNode): SpineEvidence {
    const from =
      node.basis === "unconfirmed"
        ? EVIDENCE_FROM.suggested
        : node.basis === "stated"
          ? EVIDENCE_FROM.stated
          : node.basis === "quoted" && node.quote
            ? EVIDENCE_FROM.source(sources.get(node.quote.source_id))
            : EVIDENCE_FROM.none;
    return {
      kind: node.basis === "unconfirmed" ? "suggestion" : "evidence",
      id: node.id,
      basis: node.basis ?? null,
      text: typed.get(node.id) ?? node.text,
      unsent: typed.has(node.id),
      from,
      note:
        node.doc_role === "backing"
          ? EVIDENCE_FROM.backing
          : node.doc_role === "omit"
            ? EVIDENCE_FROM.omitted
            : null,
      parked: node.doc_role === "omit",
    };
  }

  function entry(node: GraphNode): SpineEntry {
    const paragraph = outline.get(node.id);
    const kids = childrenOf(node.id);
    const children: SpineChild[] = [
      ...kids.filter((k) => k.kind === "evidence").map(evidence),
      ...kids
        .filter((k) => k.kind === "gap")
        .map((k): SpineGap => ({ kind: "gap", id: k.id, label: k.label, question: k.text })),
      ...kids
        .filter((k) => k.kind === "point")
        .map((k): SpineSubPoint => ({ kind: "point", id: k.id, entry: entry(k) })),
    ];
    const drafted = view.draft !== null && paragraph !== undefined;
    const state = drafted ? view.draft_status.paragraphs[paragraph.id] : undefined;
    return {
      id: node.id,
      kind: node.kind as SpineEntry["kind"],
      text: typed.get(node.id) ?? node.text,
      unsent: typed.has(node.id),
      thread: threadOf(view, node.id),
      becomes: view.roles[node.id] ?? "",
      length: paragraph ? lengthLine(paragraph.sentences) : null,
      stale: state === "stale" || state === "new",
      parked: view.status[node.id] === "parked" || node.doc_role === "omit",
      status: node.kind === "point" ? ((view.status[node.id] as PointStatus | undefined) ?? null) : null,
      support: view.support[node.id] ?? null,
      children,
    };
  }

  const main = graph.nodes.find((n) => n.kind === "main_point");
  const ask = graph.nodes.find((n) => n.kind === "ask");
  if (!main || !ask) throw new Error("A graph always has a main point and an ask.");
  return {
    main: entry(main),
    points: childrenOf(main.id)
      .filter((n) => n.kind === "point")
      .map(entry),
    ask: entry(ask),
  };
}
