import type { BoardView, Change, DocRole, GraphNode, IntRange, NodeStyle } from "@writing-assistant/contracts";
import { ROLE_COPY } from "../copy";

// What a node becomes and how it is written, read from the BoardView (2.5, 2.8). Nothing here asks
// the server anything: the popovers draw from these and send the change the writer made.

type Place = "main_point" | "top_point" | "child_point" | "loose_point" | "evidence" | "ask" | "other";

function parentOf(view: BoardView, id: string): GraphNode | undefined {
  const target = view.graph.edges.find((e) => e.relation === "supports" && e.source === id)?.target;
  return target === undefined ? undefined : view.graph.nodes.find((n) => n.id === target);
}

function placeOf(view: BoardView, node: GraphNode): Place {
  if (node.kind === "main_point") return "main_point";
  if (node.kind === "ask") return "ask";
  if (node.kind === "evidence") return "evidence";
  if (node.kind !== "point") return "other";
  const parent = parentOf(view, node.id);
  if (parent?.kind === "main_point") return "top_point";
  if (parent?.kind === "point") return "child_point";
  return "loose_point";
}

/** The roles a node may take, in the order the popover lists them (2.5). */
const ALLOWED: Record<Place, DocRole[]> = {
  main_point: ["opening"],
  top_point: ["paragraph", "sentence", "omit"],
  child_point: ["sentence", "bullet", "paragraph", "omit"],
  loose_point: ["paragraph", "sentence", "bullet", "omit"],
  evidence: ["sentence", "bullet", "backing", "omit"],
  ask: ["closing"],
  other: [],
};

const DEFAULT_ROLE: Record<Place, DocRole | null> = {
  main_point: "opening",
  top_point: "paragraph",
  child_point: "sentence",
  loose_point: "paragraph",
  evidence: "sentence",
  ask: "closing",
  other: null,
};

const OWNS_PARAGRAPH: DocRole[] = ["opening", "paragraph", "closing"];

export type RoleOption = { role: DocRole; label: string; note: string; checked: boolean };

/** The number of the paragraph a node leads, counting the body paragraphs only (2.5). */
function paragraphNumber(view: BoardView, id: string): number | null {
  const body = view.outline.paragraphs.filter((p) => ["opening", "body", "closing"].includes(p.role));
  const at = body.findIndex((p) => p.owner_id === id);
  return at < 0 ? null : at + 1;
}

/** Every role the node may take, each with its name and one line on what it does; the current one is checked. */
export function roleOptions(view: BoardView, id: string): RoleOption[] {
  const node = view.graph.nodes.find((n) => n.id === id);
  if (!node) return [];
  const place = placeOf(view, node);
  const current = node.doc_role === "auto" ? DEFAULT_ROLE[place] : node.doc_role;
  return ALLOWED[place].map((role): RoleOption => {
    const checked = role === current;
    switch (role) {
      case "paragraph": {
        const n = paragraphNumber(view, id);
        const note = checked && n !== null ? ROLE_COPY.paragraph.leads(n) : ROLE_COPY.paragraph.other;
        return { role, label: ROLE_COPY.paragraph.label, note, checked };
      }
      case "sentence":
        return { role, checked, ...(place === "top_point" ? ROLE_COPY.sentenceOfOpening : ROLE_COPY.sentence) };
      case "bullet":
      case "backing":
      case "omit":
      case "opening":
      case "closing":
        return { role, checked, ...ROLE_COPY[role] };
      default:
        return { role, label: role, note: "", checked };
    }
  });
}

/** Choosing the role a node already follows by default sends "auto", so it keeps following its place. */
export function roleChange(view: BoardView, id: string, role: DocRole): Extract<Change, { op: "edit" }> {
  const node = view.graph.nodes.find((n) => n.id === id);
  const fallback = node ? DEFAULT_ROLE[placeOf(view, node)] : null;
  return { op: "edit", id, doc_role: role === fallback ? "auto" : role };
}

export type StyleField = { range: IntRange; inherited: boolean };

export type NodeStyleView = {
  /** The node owns a paragraph: its sentences are the paragraph's length. Otherwise, how many it gets. */
  paragraph: boolean;
  sentences: StyleField;
  words: StyleField;
  support: StyleField;
  note: string;
  /** Anything the node sets itself: "Reset to document" has something to clear. */
  overridden: boolean;
};

/** A node's length and style, with each value marked as its own or inherited (2.8). */
export function nodeStyle(view: BoardView, id: string): NodeStyleView {
  const node = view.graph.nodes.find((n) => n.id === id);
  const doc = view.graph.style;
  const own = node?.style;
  const place = node ? placeOf(view, node) : "other";
  const role = node ? (node.doc_role === "auto" ? DEFAULT_ROLE[place] : node.doc_role) : null;
  const paragraph = role !== null && OWNS_PARAGRAPH.includes(role);

  // Words in a sentence: the node, then its parent chain, then the document.
  let words: IntRange | null = own?.words_per_sentence ?? null;
  let inherited = words === null;
  for (let at = node && parentOf(view, node.id), depth = 0; words === null && at && depth < 8; depth += 1) {
    words = at.style.words_per_sentence ?? null;
    at = parentOf(view, at.id);
  }

  const pick = (mine: IntRange | null | undefined, fallback: IntRange): StyleField =>
    mine ? { range: mine, inherited: false } : { range: fallback, inherited: true };
  const note = own?.note ?? "";
  return {
    paragraph,
    sentences: pick(own?.sentences, paragraph ? doc.sentences_per_paragraph : { min: 1, max: 1 }),
    words: own?.words_per_sentence
      ? { range: own.words_per_sentence, inherited: false }
      : { range: words ?? doc.words_per_sentence, inherited },
    support: pick(own?.support, doc.support_per_point),
    note,
    overridden:
      note !== "" ||
      Boolean(own?.sentences || own?.words_per_sentence || own?.support || own?.emphasis),
  };
}

/** What clears a node's own style: `set_style` with a node replaces the whole of it. */
export const RESET_STYLE: NodeStyle = {
  note: "",
  sentences: null,
  words_per_sentence: null,
  support: null,
  emphasis: null,
};

/** The node's whole style with one change laid over it: the server replaces it, it does not merge. */
export function fullStyle(view: BoardView, id: string, patch: Partial<NodeStyle>): NodeStyle {
  const own = view.graph.nodes.find((n) => n.id === id)?.style;
  return {
    note: own?.note ?? "",
    sentences: own?.sentences ?? null,
    words_per_sentence: own?.words_per_sentence ?? null,
    support: own?.support ?? null,
    emphasis: own?.emphasis ?? null,
    ...patch,
  };
}

/** The part of the document's style the Style sheet edits (5.6). */
export type DocumentStyle = {
  brief: string;
  target_words: IntRange;
  sentences_per_paragraph: IntRange;
  words_per_sentence: IntRange;
  support_per_point: IntRange;
  greeting: string;
  sign_off: string;
};

export function documentStyle(view: BoardView): DocumentStyle {
  const s = view.graph.style;
  return {
    brief: s.brief,
    target_words: s.target_words,
    sentences_per_paragraph: s.sentences_per_paragraph,
    words_per_sentence: s.words_per_sentence,
    support_per_point: s.support_per_point,
    greeting: s.greeting,
    sign_off: s.sign_off,
  };
}

const sameRange = (a: IntRange, b: IntRange) => a.min === b.min && a.max === b.max;

/** Only the fields that differ: `set_style` without a node merges them into the document's style. */
export function documentChanges(before: DocumentStyle, after: DocumentStyle): Partial<DocumentStyle> {
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(after) as (keyof DocumentStyle)[]) {
    const a = after[key];
    const b = before[key];
    const same = typeof a === "string" ? a === b : sameRange(a, b as IntRange);
    if (!same) out[key] = a;
  }
  return out as Partial<DocumentStyle>;
}
