import type {
  Basis,
  BoardView,
  Change,
  DocType,
  DraftParagraph,
  DraftSentence,
  DraftUpdate,
  GraphNode,
  GraphSummary,
  IntRange,
  NodeKind,
  PointStatus,
  RequirementStatus,
  SourceText,
  SupportCount,
} from "@writing-assistant/contracts";
import { CONNECT_COPY, DOC_TYPE_NAMES, EVIDENCE_FROM, NAMES, NOTICES, REFUSED, REQUIREMENT_COPY, TRACE_NOTES, plural } from "../copy";
import { type DiffRun, diffText } from "../lib/diff";
import { codePointLength, sliceByCodePoints } from "../lib/offsets";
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

/** The soft fill of the same thread: behind a selected sentence. A line with no thread has none. */
export function threadTint(thread: number | null): string {
  if (thread === null) return "var(--wg-surface-2)";
  return `var(--wg-tint-${((thread - 1) % THREAD_COLOURS) + 1})`;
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

/** What the job asks for, as the lane shows it: the words, whether a point answers it, and who. */
export type SpineRequirement = {
  id: string;
  text: string;
  status: RequirementStatus;
  /** The line under it: "Answered in paragraph 4", "Its point has no support yet" or "Not answered yet". */
  becomes: string;
  /** The points that answer it, in the order of the rows. */
  answeredBy: string[];
};

/** The requirements lane: only a graph with requirements has one. */
export type RequirementLane = {
  label: string;
  /** Requirements no point answers: each gets a row of its own after the points. */
  unanswered: SpineRequirement[];
};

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
  /** The requirements this point answers, in the posting's order. */
  requirements: SpineRequirement[];
  children: SpineChild[];
};

export type Spine = { main: SpineEntry; points: SpineEntry[]; ask: SpineEntry; lane: RequirementLane | null };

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
  // Backing the draft names inside another unit's sentence, such as a figure folded into its point's sentence.
  const cited = new Set(
    (view.draft?.paragraphs ?? []).flatMap((p) =>
      p.sentences.flatMap((s) => s.links.filter((l) => l.evidence_id !== s.node_id).map((l) => l.evidence_id)),
    ),
  );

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
          ? cited.has(node.id)
            ? EVIDENCE_FROM.cited
            : EVIDENCE_FROM.backing
          : node.doc_role === "omit"
            ? EVIDENCE_FROM.omitted
            : null,
      parked: node.doc_role === "omit",
    };
  }

  /** The points in the order of the rows: each top-level point, then the points under it. */
  function rowOrder(mainId: string): string[] {
    return childrenOf(mainId)
      .filter((n) => n.kind === "point")
      .flatMap((p) => [p.id, ...childrenOf(p.id).filter((c) => c.kind === "point").map((c) => c.id)]);
  }

  const requirementNodes = graph.nodes.filter((n) => n.kind === "requirement").sort(byPlace);
  let rows: string[] = [];

  function requirement(node: GraphNode): SpineRequirement {
    const status = (view.status[node.id] as RequirementStatus | undefined) ?? "unanswered";
    return {
      id: node.id,
      text: node.text,
      status,
      becomes: status === "claimed" ? REQUIREMENT_COPY.claimed : (view.roles[node.id] ?? ""),
      answeredBy: graph.edges
        .filter((e) => e.relation === "addresses" && e.target === node.id && rows.includes(e.source))
        .map((e) => e.source)
        .sort((a, b) => rows.indexOf(a) - rows.indexOf(b)),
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
      requirements:
        node.kind === "point"
          ? requirementNodes.map(requirement).filter((r) => r.answeredBy.includes(node.id))
          : [],
      children,
    };
  }

  const main = graph.nodes.find((n) => n.kind === "main_point");
  const ask = graph.nodes.find((n) => n.kind === "ask");
  if (!main || !ask) throw new Error("A graph always has a main point and an ask.");
  rows = rowOrder(main.id);
  return {
    main: entry(main),
    points: childrenOf(main.id)
      .filter((n) => n.kind === "point")
      .map(entry),
    ask: entry(ask),
    lane:
      requirementNodes.length === 0
        ? null
        : {
            label: view.labels.requirements,
            unanswered: requirementNodes.map(requirement).filter((r) => r.answeredBy.length === 0),
          },
  };
}

export type MoveTarget = { id: string; label: string };

const MENU_WORDS = 48;

const short = (text: string) => (text.length > MENU_WORDS ? `${text.slice(0, MENU_WORDS - 1)}…` : text);

/** Every point on the board with its place ("2", "2.1"), top-level points first, each followed by its own. */
function placedPoints(board: Spine): { entry: SpineEntry; place: string }[] {
  const places: { entry: SpineEntry; place: string }[] = [];
  board.points.forEach((point, i) => {
    places.push({ entry: point, place: `${i + 1}` });
    point.children
      .flatMap((child) => (child.kind === "point" ? [child.entry] : []))
      .forEach((sub, j) => places.push({ entry: sub, place: `${i + 1}.${j + 1}` }));
  });
  return places;
}

/**
 * The points a piece of support can be moved under: every point but the one it hangs from. Each
 * is named by its place and its first words, so the menu can say which is which.
 */
export function moveUnderTargets(board: Spine, id: string): MoveTarget[] {
  const places = placedPoints(board);
  const supports = (entry: SpineEntry) =>
    entry.children.some((child) => (child.kind === "evidence" || child.kind === "suggestion") && child.id === id);
  const parent = places.find(({ entry }) => supports(entry));
  if (!parent) return [];
  return places
    .filter(({ entry }) => entry.id !== parent.entry.id)
    .map(({ entry, place }) => ({ id: entry.id, label: `${NAMES.point} ${place}: ${short(entry.text)}` }));
}

/** Something the server keeps but does not write: not placed under the main point or the ask (2.4). */
export type TrayItem = {
  id: string;
  kind: "point" | "evidence" | "gap";
  text: string;
  /** A missing detail's short name. */
  label: string | null;
  /** How many other unconnected nodes hang from it: they move with it when it is connected. */
  under: number;
};

/** The nodes of the "Not connected" tray: the ones at the top of each unconnected group, once. */
export function trayItems(view: BoardView): TrayItem[] {
  const away = new Set(view.outline.unplaced);
  if (away.size === 0) return [];
  const { graph } = view;
  const roots = graph.nodes.filter((n) => {
    if (!away.has(n.id)) return false;
    const parent = parentId(graph, n);
    return parent === null || !away.has(parent);
  });
  const byId = new Map(graph.nodes.map((n) => [n.id, n]));
  const top = (node: GraphNode): string => {
    let at = node;
    for (let depth = 0; depth < 8; depth += 1) {
      const parent = parentId(graph, at);
      const next = parent === null ? undefined : byId.get(parent);
      if (!next || !away.has(next.id)) break;
      at = next;
    }
    return at.id;
  };
  const under = new Map<string, number>();
  for (const id of away) {
    const node = byId.get(id);
    if (!node) continue;
    const root = top(node);
    if (root !== id) under.set(root, (under.get(root) ?? 0) + 1);
  }
  return roots.flatMap((n) =>
    n.kind === "point" || n.kind === "evidence" || n.kind === "gap"
      ? [
          {
            id: n.id,
            kind: n.kind,
            text: n.text,
            label: n.kind === "gap" ? n.label || null : null,
            under: under.get(n.id) ?? 0,
          },
        ]
      : [],
  );
}

/**
 * Where an unconnected node can go (2.3). A point goes to the top level or under a top-level
 * point; support and a missing detail go under any point on the board.
 */
export function connectTargets(board: Spine, kind: TrayItem["kind"]): MoveTarget[] {
  if (kind === "point") {
    return [
      { id: board.main.id, label: CONNECT_COPY.topLevel },
      ...board.points.map((entry, i) => ({ id: entry.id, label: CONNECT_COPY.under(i + 1, short(entry.text)) })),
    ];
  }
  return placedPoints(board).map(({ entry, place }) => ({
    id: entry.id,
    label: `${NAMES.point} ${place}: ${short(entry.text)}`,
  }));
}

// The draft on screen (5.6, 5.7). Everything here is read from the BoardView the board already
// holds: drawing a trace or an underline never asks the server anything.

const QUOTE_CONTEXT = 80;
const FIXED_ROLES = new Set(["greeting", "sign_off"]);

/** "Greeting", "Sign-off" or "Paragraph 2 of 5"; the outline's own words while it has them. */
export function paragraphLabel(view: BoardView, id: string): string {
  const outlined = view.outline.paragraphs.find((p) => p.id === id);
  if (outlined) return outlined.becomes;
  const paragraphs = view.draft?.paragraphs ?? [];
  const found = paragraphs.find((p) => p.id === id);
  if (!found) return "";
  if (found.role === "greeting") return "Greeting";
  if (found.role === "sign_off") return "Sign-off";
  const body = paragraphs.filter((p) => !FIXED_ROLES.has(p.role));
  return `Paragraph ${body.indexOf(found) + 1} of ${body.length}`;
}

export type TraceQuote = {
  sourceId: string;
  sourceLabel: string;
  /** "chars:73-125", as the server writes it. */
  locator: string;
  start: number;
  end: number;
  exact: string;
  /** Up to 80 characters of the source on each side of the quote. */
  before: string;
  after: string;
};

export type TraceEvidence = {
  id: string;
  text: string;
  basis: Basis | null;
  /** The words of the sentence that rest on this evidence; none when the point's own sentence lists it. */
  phrase: string | null;
  note: string | null;
  quote: TraceQuote | null;
};

export type TraceNode = {
  id: string;
  kind: NodeKind;
  text: string;
  becomes: string;
  status: PointStatus | null;
  thread: number | null;
};

/** What the posting asks for that the sentence's point answers, with the words it quotes. */
export type TraceRequirement = { id: string; text: string; quote: TraceQuote | null };

export type SentenceTrace = {
  sentenceId: string;
  sentence: string;
  paragraph: string;
  node: TraceNode | null;
  evidence: TraceEvidence[];
  requirements: TraceRequirement[];
  gaps: string[];
  /** The ids of those details, for going to them on the board. */
  gapIds: string[];
  note: string | null;
};

/** A node's quote with the words round it, as its source holds them; none when it quotes nothing. */
function quoteOf(sources: Map<string, SourceText>, node: GraphNode): TraceQuote | null {
  const ref = node.quote ?? null;
  const source = ref ? sources.get(ref.source_id) : undefined;
  if (!ref || !source) return null;
  return {
    sourceId: source.id,
    sourceLabel: source.label,
    locator: `chars:${ref.char_start}-${ref.char_end}`,
    start: ref.char_start,
    end: ref.char_end,
    exact: ref.exact,
    before: source.text.slice(Math.max(0, ref.char_start - QUOTE_CONTEXT), ref.char_start),
    after: source.text.slice(ref.char_end, ref.char_end + QUOTE_CONTEXT),
  };
}

function findSentence(
  view: BoardView,
  id: string,
): { paragraph: DraftParagraph; sentence: DraftSentence } | null {
  for (const paragraph of view.draft?.paragraphs ?? []) {
    const sentence = paragraph.sentences.find((s) => s.id === id);
    if (sentence) return { paragraph, sentence };
  }
  return null;
}

/** Where one sentence came from: its point, the evidence, the quote in its source. */
export function trace(view: BoardView, sentenceId: string): SentenceTrace | null {
  const draft = view.draft;
  const found = findSentence(view, sentenceId);
  if (!draft || !found) return null;
  const { paragraph, sentence } = found;
  const { graph } = view;
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const base = {
    sentenceId,
    sentence: sentence.selector.exact,
    paragraph: paragraphLabel(view, paragraph.id),
  };
  const gapNodes = sentence.placeholders.flatMap((id) => {
    const gap = nodes.get(id);
    return gap ? [gap] : [];
  });
  const gaps = gapNodes.map((gap) => gap.text);
  const gapIds = gapNodes.map((gap) => gap.id);

  if (sentence.node_id === null) {
    return { ...base, node: null, evidence: [], requirements: [], gaps, gapIds, note: TRACE_NOTES.fixed };
  }
  const written = nodes.get(sentence.node_id);
  const parent = written && written.kind === "evidence" ? parentId(graph, written) : null;
  const owner = written?.kind === "evidence" ? (parent ? nodes.get(parent) : undefined) : written;
  if (!written || !owner) {
    return { ...base, node: null, evidence: [], requirements: [], gaps, gapIds, note: TRACE_NOTES.gone };
  }

  const unit = view.outline.paragraphs
    .find((p) => p.id === paragraph.id)
    ?.units.find((u) => u.node_id === sentence.node_id);
  const ids = [...new Set([...sentence.links.map((l) => l.evidence_id), ...(unit?.evidence_ids ?? [])])];
  const sources = new Map(graph.sources.map((source) => [source.id, source]));
  const evidence = ids.flatMap((id): TraceEvidence[] => {
    const node = nodes.get(id);
    if (!node) return [];
    return [
      {
        id,
        text: node.text,
        basis: node.basis ?? null,
        phrase: sentence.links.find((l) => l.evidence_id === id)?.phrase ?? null,
        note:
          node.basis === "stated"
            ? EVIDENCE_FROM.stated
            : node.basis === "unconfirmed"
              ? EVIDENCE_FROM.suggested
              : null,
        quote: quoteOf(sources, node),
      },
    ];
  });

  const status = (view.status[owner.id] as PointStatus | undefined) ?? null;
  const note = sentence.link_lost ? TRACE_NOTES.lost : status === "bare" ? TRACE_NOTES.bare : null;
  return {
    ...base,
    node: {
      id: owner.id,
      kind: owner.kind,
      text: owner.text,
      becomes: view.roles[owner.id] ?? "",
      status,
      thread: threadOf(view, owner.id),
    },
    evidence,
    requirements: graph.edges
      .filter((e) => e.relation === "addresses" && e.source === owner.id)
      .flatMap((e) => {
        const need = nodes.get(e.target);
        return need ? [{ id: need.id, text: need.text, quote: quoteOf(sources, need) }] : [];
      }),
    gaps,
    gapIds,
    note,
  };
}

export type DraftPart =
  | { kind: "text"; text: string }
  | { kind: "link"; evidenceId: string; text: string }
  | { kind: "pill"; gapId: string; label: string; text: string }
  /** Words the writer added that no part of the graph holds (3.4). Shown only on request. */
  | { kind: "added"; text: string };

/** backed: some words rest on evidence; plain: the point's own claim; bare: nothing behind it. */
export type SentenceState = "backed" | "plain" | "bare" | "fixed" | "lost";

export type SentenceRow = {
  id: string;
  nodeId: string | null;
  state: SentenceState;
  text: string;
  parts: DraftPart[];
};

/** A sentence, or the space between two. The pieces of a paragraph spell out its text exactly. */
export type DraftPiece = { kind: "sentence"; sentence: SentenceRow } | { kind: "space"; text: string };

type RowBase = {
  id: string;
  label: string;
  /** 1 to N among the opening, thread and closing paragraphs; none for the greeting and sign-off. */
  number: number | null;
  thread: number | null;
  fixed: boolean;
  state: "fresh" | "out_of_date";
  /** Rewritten by the last update. */
  changed: boolean;
  /** The writer edited this paragraph's text outside the graph. */
  manual: boolean;
};

export type DraftRow =
  | (RowBase & {
      kind: "paragraph";
      pieces: DraftPiece[];
      sentences: SentenceRow[];
      /** What the last update changed in this paragraph, word by word; null when it kept it. */
      diff: DiffRun[] | null;
    })
  | (RowBase & { kind: "new"; text: string });

const MISSING = /\[missing: ([^\]]+)\]/g;

function sentenceRow(view: BoardView, sentence: DraftSentence): SentenceRow {
  const draft = view.draft!;
  const nodes = new Map(view.graph.nodes.map((n) => [n.id, n]));
  const start = sentence.selector.char_start;
  const end = sentence.selector.char_end;
  const text = draft.text.slice(start, end);

  type Range = { start: number; end: number; part: DraftPart };
  const ranges: Range[] = [];
  for (const link of sentence.links) {
    if (link.char_start < start || link.char_end > end || link.char_end <= link.char_start) continue;
    ranges.push({
      start: link.char_start - start,
      end: link.char_end - start,
      part: { kind: "link", evidenceId: link.evidence_id, text: draft.text.slice(link.char_start, link.char_end) },
    });
  }
  const gaps = sentence.placeholders.flatMap((id) => {
    const node = nodes.get(id);
    return node ? [{ id, label: node.label }] : [];
  });
  for (const match of text.matchAll(MISSING)) {
    const gap = gaps.find((g) => g.label === match[1]);
    if (!gap || match.index === undefined) continue;
    ranges.push({
      start: match.index,
      end: match.index + match[0].length,
      part: { kind: "pill", gapId: gap.id, label: gap.label, text: match[0] },
    });
  }
  for (const [from, to] of sentence.added) {
    if (from < 0 || to > text.length || to <= from) continue;
    ranges.push({ start: from, end: to, part: { kind: "added", text: text.slice(from, to) } });
  }
  ranges.sort((a, b) => a.start - b.start);

  const parts: DraftPart[] = [];
  let cursor = 0;
  for (const range of ranges) {
    if (range.start < cursor) continue;
    if (range.start > cursor) parts.push({ kind: "text", text: text.slice(cursor, range.start) });
    parts.push(range.part);
    cursor = range.end;
  }
  if (cursor < text.length) parts.push({ kind: "text", text: text.slice(cursor) });

  const owner = sentence.node_id === null ? undefined : trace(view, sentence.id)?.node;
  const state: SentenceState =
    sentence.node_id === null
      ? "fixed"
      : sentence.link_lost
        ? "lost"
        : sentence.links.length > 0
          ? "backed"
          : owner?.status === "bare"
            ? "bare"
            : "plain";
  return { id: sentence.id, nodeId: sentence.node_id, state, text, parts };
}

/**
 * The draft as the pane draws it, in the order of the text, with a held place for each outline
 * paragraph that has not been written yet. `changed` is the paragraphs the last update rewrote.
 */
export function draftRows(view: BoardView, changed: string[]): DraftRow[] {
  const draft = view.draft;
  if (!draft) return [];
  const status = view.draft_status;
  const outline = view.outline.paragraphs;
  const drafted = new Set(draft.paragraphs.map((p) => p.id));

  // The draft's own order, with each unwritten outline paragraph set after the one before it.
  const order: string[] = draft.paragraphs.map((p) => p.id);
  outline.forEach((paragraph, at) => {
    if (drafted.has(paragraph.id)) return;
    const before = at === 0 ? undefined : outline[at - 1].id;
    const place = before === undefined ? 0 : order.indexOf(before) + 1;
    order.splice(place, 0, paragraph.id);
  });

  let number = 0;
  return order.map((id): DraftRow => {
    const written = draft.paragraphs.find((p) => p.id === id);
    const planned = outline.find((p) => p.id === id);
    const role = written?.role ?? planned?.role;
    const fixed = role !== undefined && FIXED_ROLES.has(role);
    if (!fixed) number += 1;
    const base: RowBase = {
      id,
      label: paragraphLabel(view, id),
      number: fixed ? null : number,
      thread: written?.thread ?? planned?.thread ?? null,
      fixed,
      state: ["stale", "new", "removed"].includes(status.paragraphs[id] ?? "fresh") ? "out_of_date" : "fresh",
      changed: changed.includes(id),
      manual: status.manual.includes(id),
    };
    if (!written) {
      return { ...base, kind: "new", text: planned?.units[0]?.text ?? "" };
    }
    const sentences = written.sentences.map((s) => sentenceRow(view, s));
    const pieces: DraftPiece[] = [];
    let at = written.char_start;
    written.sentences.forEach((sentence, i) => {
      if (sentence.selector.char_start > at) {
        pieces.push({ kind: "space", text: draft.text.slice(at, sentence.selector.char_start) });
      }
      pieces.push({ kind: "sentence", sentence: sentences[i] });
      at = sentence.selector.char_end;
    });
    if (at < written.char_end) pieces.push({ kind: "space", text: draft.text.slice(at, written.char_end) });
    const old = draft.previous[id];
    const text = draft.text.slice(written.char_start, written.char_end);
    const runs = old === undefined || old === text ? null : diffText(old, text);
    return { ...base, kind: "paragraph", pieces, sentences, diff: runs };
  });
}

/**
 * What the draft will weigh after an update, for the length bar's tick (5.9): the outline's count,
 * and only while the draft is out of date. A reordered draft has the same words, and none
 * written has nothing to compare with.
 */
export function plannedWords(view: BoardView): number | null {
  if (!view.draft || view.draft_status.overall !== "out_of_date") return null;
  return view.outline.planned_words;
}

export type UpdateButton = {
  label: string;
  /** Paragraphs behind the draft, shown beside the label. */
  count: number | null;
  disabled: boolean;
};

/** The one primary button: what it says and whether it can be pressed (5.7). */
export function updateButton(draft: GraphSummary["draft"], writing: boolean): UpdateButton {
  if (writing) return { label: NAMES.writing, count: null, disabled: true };
  if (draft.status === "none") return { label: NAMES.writeDraft, count: null, disabled: false };
  if (cardAction(draft) === "update") {
    return { label: NAMES.updateDraft, count: draft.out_of_date > 0 ? draft.out_of_date : null, disabled: false };
  }
  return { label: NAMES.upToDate, count: null, disabled: true };
}

/** The toast after an update: what was rewritten, what was kept, and what was set aside (5.8). */
export function updateNotice(update: DraftUpdate, view: BoardView): string {
  const fixed = new Set((view.draft?.paragraphs ?? []).filter((p) => FIXED_ROLES.has(p.role)).map((p) => p.id));
  const rewritten = update.changed.filter((id) => !fixed.has(id)).length;
  const unchanged = update.kept.filter((id) => !fixed.has(id)).length;
  const parts = [
    NOTICES.draftUpdated,
    rewritten === 0
      ? NOTICES.nothingRewritten
      : `${plural(rewritten, "paragraph", "paragraphs")} rewritten, ${unchanged} unchanged.`,
  ];
  for (const refused of update.rejected) {
    const number = /^Paragraph (\d+)/.exec(paragraphLabel(view, refused.id))?.[1];
    const why = refused.errors.some((e) => e.code === "number_not_backed")
      ? REFUSED.number_not_backed
      : REFUSED.other;
    parts.push(
      `ChatGPT's version of ${number ? `paragraph ${number}` : "a paragraph"} ${why}, so your own wording is shown.`,
    );
  }
  return parts.join(" ");
}

/** A stretch of a source: plain, or the words one piece of evidence quotes. */
export type SourceSegment = {
  text: string;
  evidenceId: string | null;
  active: boolean;
  /** The code point of the whole source at which this segment starts. */
  start: number;
};

/**
 * A source's whole text in order, with each quoted span set apart. `active` marks the spans of the
 * evidence being traced. A span that overlaps one already marked is left plain rather than split.
 */
export function sourceSegments(view: BoardView, sourceId: string, active: string[]): SourceSegment[] {
  const source = view.graph.sources.find((s) => s.id === sourceId);
  if (!source) return [];
  const total = codePointLength(source.text);
  const spans = view.graph.nodes
    .flatMap((n) => (n.quote && n.quote.source_id === sourceId ? [{ id: n.id, ...n.quote }] : []))
    .filter((q) => q.char_start >= 0 && q.char_end > q.char_start && q.char_end <= total)
    .sort((a, b) => a.char_start - b.char_start);
  const segments: SourceSegment[] = [];
  let cursor = 0;
  for (const span of spans) {
    if (span.char_start < cursor) continue;
    if (span.char_start > cursor) {
      segments.push({
        text: sliceByCodePoints(source.text, cursor, span.char_start),
        evidenceId: null,
        active: false,
        start: cursor,
      });
    }
    segments.push({
      text: sliceByCodePoints(source.text, span.char_start, span.char_end),
      evidenceId: span.id,
      active: active.includes(span.id),
      start: span.char_start,
    });
    cursor = span.char_end;
  }
  if (cursor < total) {
    segments.push({
      text: sliceByCodePoints(source.text, cursor, total),
      evidenceId: null,
      active: false,
      start: cursor,
    });
  }
  return segments;
}
