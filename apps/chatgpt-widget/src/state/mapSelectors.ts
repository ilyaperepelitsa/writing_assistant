import type { BoardView, GraphNode, PointStatus, RequirementStatus, SupportCount } from "@writing-assistant/contracts";
import { DOC_COPY, EVIDENCE_FROM, MAP_COPY, plural, REQUIREMENT_COPY, ROLE_COPY } from "../copy";
import type { MapKind } from "../lib/mapLayout";
import { supportWords } from "../viz/marks";
import type { PendingEdit } from "./reducer";
import { threadOf, type Spine, type SpineEntry } from "./selectors";

// What a map node and a document reference say, read off the view. Pure: the components only draw it.

export type MapInfo = {
  id: string;
  kind: MapKind;
  /** The words of the node: its text, a source's label, a missing detail's label. */
  text: string;
  /** The line under the words: where support is from, what a point becomes, whether a requirement is answered. */
  line: string;
  /** What a missing detail asks the writer. */
  question: string | null;
  thread: number | null;
  support: SupportCount | null;
  supportWords: string | null;
  status: PointStatus | RequirementStatus | null;
  /** The writer typed these words and the server has not answered yet. */
  unsent: boolean;
  /** Support ChatGPT proposed that the writer has not confirmed. */
  suggested: boolean;
  parked: boolean;
  /** The words can be edited in place (a source, a missing detail and a requirement are not edited here). */
  editable: boolean;
};

export function mapInfo(view: BoardView, pending: PendingEdit[]): Map<string, MapInfo> {
  const typed = new Map(pending.map((edit) => [edit.id, edit.text]));
  const info = new Map<string, MapInfo>();

  for (const source of view.graph.sources) {
    info.set(source.id, {
      id: source.id,
      kind: "source",
      text: source.label,
      line: plural(view.source_use[source.id]?.quotes ?? 0, "quote", "quotes"),
      question: null,
      thread: null,
      support: null,
      supportWords: null,
      status: null,
      unsent: false,
      suggested: false,
      parked: false,
      editable: false,
    });
  }

  for (const node of view.graph.nodes) {
    const kind = node.kind as MapKind;
    const words = typed.get(node.id) ?? node.text;
    const base: MapInfo = {
      id: node.id,
      kind,
      text: words,
      line: "",
      question: null,
      thread: threadOf(view, node.id),
      support: null,
      supportWords: null,
      status: null,
      unsent: typed.has(node.id),
      suggested: false,
      parked: node.doc_role === "omit" || view.status[node.id] === "parked",
      editable: false,
    };
    if (kind === "evidence") {
      base.line = basisWords(node);
      base.suggested = node.basis === "unconfirmed";
      base.editable = true;
    } else if (kind === "gap") {
      base.text = node.label;
      base.question = node.text;
    } else if (kind === "requirement") {
      const status = (view.status[node.id] as RequirementStatus | undefined) ?? "unanswered";
      base.status = status;
      base.line =
        status === "unanswered"
          ? REQUIREMENT_COPY.noPoint
          : status === "claimed"
            ? REQUIREMENT_COPY.claimed
            : (view.roles[node.id] ?? REQUIREMENT_COPY.state.answered);
    } else {
      base.editable = true;
      base.line =
        kind === "main_point" ? ROLE_COPY.opening.label : kind === "ask" ? ROLE_COPY.closing.label : (view.roles[node.id] ?? "");
      if (kind === "point") {
        base.status = (view.status[node.id] as PointStatus | undefined) ?? null;
        base.support = view.support[node.id] ?? null;
        base.supportWords = base.support ? supportWords(base.support) : null;
      }
    }
    info.set(node.id, base);
  }
  return info;
}

/** "Quoted", "You said this" or "Suggested by ChatGPT": the basis of a piece of support, in words. */
export function basisWords(node: GraphNode): string {
  if (node.basis === "unconfirmed") return EVIDENCE_FROM.suggested;
  if (node.basis === "stated") return EVIDENCE_FROM.stated;
  return node.quote ? MAP_COPY.quoted : EVIDENCE_FROM.none;
}

export type QuoteNumber = {
  number: number;
  /** The first piece of support to use the quote: the one a click on the number opens. */
  evidenceId: string;
  /** The words, quoted or typed. */
  text: string;
  sourceId: string | null;
  sourceLabel: string | null;
  /** Typed by the writer: listed without a source. */
  stated: boolean;
  /** The sentences that rest on it, in draft order. */
  sentenceIds: string[];
};

export type QuoteNumbers = {
  list: QuoteNumber[];
  /** The numbers to show after a sentence, in order of first use. */
  after: Map<string, number[]>;
};

// The same rule as the server's "Copy with sources" (graph/sources.py): one pass over the sentences in
// document order; a quoted span is numbered once by its source and offsets, typed evidence once by node,
// and an unconfirmed suggestion not at all.
export function quoteNumbers(view: BoardView): QuoteNumbers {
  const nodes = new Map(view.graph.nodes.map((n) => [n.id, n]));
  const labels = new Map(view.graph.sources.map((s) => [s.id, s.label]));
  const numbers = new Map<string, QuoteNumber>();
  const after = new Map<string, number[]>();
  const sentences = (view.draft?.paragraphs ?? [])
    .flatMap((p) => p.sentences)
    .sort((a, b) => a.selector.char_start - b.selector.char_start);
  for (const sentence of sentences) {
    const refs: number[] = [];
    for (const link of sentence.links) {
      const node = nodes.get(link.evidence_id);
      if (!node) continue;
      const key = node.quote
        ? `quote:${node.quote.source_id}:${node.quote.char_start}:${node.quote.char_end}`
        : node.basis === "stated"
          ? `stated:${node.id}`
          : null;
      if (key === null) continue;
      let entry = numbers.get(key);
      if (!entry) {
        entry = {
          number: numbers.size + 1,
          evidenceId: node.id,
          text: node.quote ? node.quote.exact : node.text,
          sourceId: node.quote?.source_id ?? null,
          sourceLabel: node.quote ? (labels.get(node.quote.source_id) ?? null) : null,
          stated: !node.quote,
          sentenceIds: [],
        };
        numbers.set(key, entry);
      }
      if (!entry.sentenceIds.includes(sentence.id)) entry.sentenceIds.push(sentence.id);
      if (!refs.includes(entry.number)) refs.push(entry.number);
    }
    if (refs.length > 0) after.set(sentence.id, refs);
  }
  return { list: [...numbers.values()], after };
}

export type Place = { siblings: string[]; nested: boolean; pieces: number };

/** Where a point or a piece of support stands among the others beside it ("Move up", "Move under…"). */
export function placeOf(rows: Spine, id: string): Place | null {
  const support = (entry: SpineEntry) =>
    entry.children.flatMap((c) => (c.kind === "evidence" || c.kind === "suggestion" ? [c.id] : []));
  const visit = (entry: SpineEntry, siblings: string[], nested: boolean): Place | null => {
    if (entry.id === id) return { siblings, nested, pieces: support(entry).length };
    if (support(entry).includes(id)) return { siblings: support(entry), nested: false, pieces: 0 };
    const subs = entry.children.flatMap((c) => (c.kind === "point" ? [c] : []));
    for (const sub of subs) {
      const found = visit(sub.entry, subs.map((s) => s.id), true);
      if (found) return found;
    }
    return null;
  };
  const top = rows.points.map((p) => p.id);
  for (const point of rows.points) {
    const found = visit(point, top, false);
    if (found) return found;
  }
  return null;
}

/** What a screen reader says for a node: its kind, its words, then the line and the marks in words. */
export function mapNodeLabel(info: MapInfo): string {
  const tail = [info.question ?? info.line, info.supportWords].filter((part) => part);
  return [`${MAP_COPY.kind[info.kind]}: ${info.text}`, ...tail].join(". ");
}

/** The point a paragraph was written from; none for the greeting and the sign-off. The outline answers for a paragraph not written yet. */
export function paragraphOwner(view: BoardView, paragraphId: string): string | null {
  const written = view.draft?.paragraphs.find((p) => p.id === paragraphId);
  if (written) return written.owner_id;
  return view.outline.paragraphs.find((p) => p.id === paragraphId)?.owner_id ?? null;
}

/** The board's row for a main point, point (sub-points too) or ask. */
export function entryOf(rows: Spine, id: string): SpineEntry | null {
  const look = (entry: SpineEntry): SpineEntry | null => {
    if (entry.id === id) return entry;
    for (const child of entry.children) {
      if (child.kind !== "point") continue;
      const found = look(child.entry);
      if (found) return found;
    }
    return null;
  };
  for (const entry of [rows.main, ...rows.points, rows.ask]) {
    const found = look(entry);
    if (found) return found;
  }
  return null;
}

export type ChecklistItem = { id: string; text: string; status: RequirementStatus; line: string };

/** What the posting asks for, in its order, each with its state in words: "Answered in paragraph 4". */
export function checklist(view: BoardView): ChecklistItem[] {
  return view.graph.nodes
    .filter((n) => n.kind === "requirement")
    .sort((a, b) => a.position - b.position)
    .map((node) => {
      const status = (view.status[node.id] as RequirementStatus | undefined) ?? "unanswered";
      const line =
        status === "answered"
          ? (view.roles[node.id] ?? REQUIREMENT_COPY.state.answered)
          : status === "claimed"
            ? REQUIREMENT_COPY.claimed
            : DOC_COPY.notAnswered;
      return { id: node.id, text: node.text, status, line };
    });
}
