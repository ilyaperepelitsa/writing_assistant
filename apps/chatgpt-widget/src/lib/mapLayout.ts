import type { BoardView, GraphNode } from "@writing-assistant/contracts";
import { CONNECT_COPY, MAP_COPY } from "../copy";
import { threadOf } from "../state/selectors";

// The map's layout (8.3). A pure function of the graph's structure and order: it never reads a
// node's text, so editing a node never moves anything. Sizes are tokens: the CSS reads the same
// width through the `--map-node-w` custom property that MapView sets from NODE_W.

export const NODE_W = 240;
export const NODE_H = 96;
export const COL_GAP = 56;
/** Between a source and its quotes: the link carries the quote's first words, and they need room to read. */
export const QUOTE_GAP = 136;
export const ROW_GAP = 24;
/** The room the words "Not connected" take above the last row. */
export const CAPTION_H = 32;

export const COL_PITCH = NODE_W + COL_GAP;
export const ROW_PITCH = NODE_H + ROW_GAP;

/** 0 sources, 1 support and missing details, 2 sub-points, 3 points, 4 requirements, 5 main point and ask, 6 their missing details. */
export type MapColumn = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export type MapKind = "source" | "evidence" | "gap" | "point" | "main_point" | "ask" | "requirement";
export type MapRelation = "supports" | "addresses" | "leads_to" | "needs" | "quote";
export type MapSide = "l" | "r" | "t" | "b";

export type MapNodeSpec = {
  id: string;
  kind: MapKind;
  column: MapColumn;
  /** In rows of ROW_PITCH; a point centred on its band sits on a half row. */
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
  /** In the row of nodes that are not connected, under the caption. */
  unplaced: boolean;
};

export type MapEdgeSpec = {
  id: string;
  source: string;
  target: string;
  relation: MapRelation;
  /** The thread of the point a `supports` edge belongs to; null for the rest. */
  thread: number | null;
  /** The first four words of the quote on a quote edge. */
  label: string | null;
  sourceHandle: MapSide;
  targetHandle: MapSide;
  /** Both ends and the relation in words, for a screen reader: colour never carries it alone. */
  description: string;
};

export type MapCaption = { x: number; y: number; text: string };
export type MapLayout = { nodes: MapNodeSpec[]; edges: MapEdgeSpec[]; caption: MapCaption | null };

type Graph = BoardView["graph"];

const rowY = (row: number) => row * ROW_PITCH;

/** Sentence-sized words for a node: its label for a source, its text for the rest, cut short. */
function nameOf(view: BoardView, id: string): string {
  const source = view.graph.sources.find((s) => s.id === id);
  if (source) return `${MAP_COPY.kind.source} ${source.label}`;
  const node = view.graph.nodes.find((n) => n.id === id);
  if (!node) return id;
  const words = node.text.length > 48 ? `${node.text.slice(0, 47)}…` : node.text;
  return `${MAP_COPY.kind[node.kind as keyof typeof MAP_COPY.kind] ?? node.kind} ${words}`;
}

/** Where a node hangs: a gap from the node that needs it, anything else from what it supports. */
function parentOf(graph: Graph, node: GraphNode): string | null {
  if (node.kind === "gap") {
    return graph.edges.find((e) => e.relation === "needs" && e.target === node.id)?.source ?? null;
  }
  return graph.edges.find((e) => e.relation === "supports" && e.source === node.id)?.target ?? null;
}

export function layoutMap(view: BoardView): MapLayout {
  const { graph } = view;
  const order = new Map(graph.nodes.map((n, i) => [n.id, i]));
  const byPlace = (a: GraphNode, b: GraphNode) =>
    a.position - b.position || (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  const away = new Set(view.outline.unplaced);

  const main = graph.nodes.find((n) => n.kind === "main_point");
  const ask = graph.nodes.find((n) => n.kind === "ask");
  if (!main || !ask) throw new Error("A graph always has a main point and an ask.");

  const childrenOf = (id: string, kind: GraphNode["kind"]) =>
    graph.nodes.filter((n) => n.kind === kind && !away.has(n.id) && parentOf(graph, n) === id).sort(byPlace);

  // What the order of the list says (outline order), what the grid says (column and row).
  const spots = new Map<string, { kind: MapKind; column: MapColumn; row: number }>();
  const listed: string[] = [];
  const put = (id: string, kind: MapKind, column: MapColumn, row: number) => {
    spots.set(id, { kind, column, row });
    listed.push(id);
  };

  // 1 and 2: each top-level point owns a band. Its own support and missing details come first, then
  // each sub-point with what backs it. The sub-points stand in the next column, level with their
  // first piece of support.
  const points = childrenOf(main.id, "point");
  let cursor = 0;
  put(main.id, "main_point", 5, 0);
  for (const point of points) {
    const start = cursor;
    let at = start;
    const supportRows = (owner: GraphNode) => {
      for (const node of [...childrenOf(owner.id, "evidence"), ...childrenOf(owner.id, "gap")]) {
        put(node.id, node.kind === "gap" ? "gap" : "evidence", 1, at);
        at += 1;
      }
    };
    put(point.id, "point", 3, start);
    supportRows(point);
    let lastChild = -1;
    for (const child of childrenOf(point.id, "point")) {
      const first = at;
      put(child.id, "point", 2, Math.max(first, lastChild + 1));
      lastChild = spots.get(child.id)!.row;
      supportRows(child);
    }
    const height = Math.max(at - start, lastChild + 1 - start, 1);
    const middle = start + (height - 1) / 2;
    spots.set(point.id, { kind: "point", column: 3, row: middle });
    cursor = start + height;
  }
  const bands = cursor;

  // 3: the main point is centred on the bands; the ask sits below the last one.
  const mainRow = bands === 0 ? 0 : (bands - 1) / 2;
  const askRow = bands === 0 ? 1 : bands;
  spots.set(main.id, { kind: "main_point", column: 5, row: mainRow });
  put(ask.id, "ask", 5, askRow);

  // Support for the ask, then for the main point itself, stands in the support column from the ask's row
  // down: below every band, so it lands on nothing.
  let under = askRow;
  for (const owner of [ask, main]) {
    for (const node of childrenOf(owner.id, "evidence")) {
      put(node.id, "evidence", 1, under);
      under += 1;
    }
  }

  // The missing details of the main point and the ask stand to the right of them, pushed down so
  // that neither group lands on the other.
  let beside = 0;
  for (const owner of [main, ask]) {
    for (const gap of childrenOf(owner.id, "gap")) {
      const row = Math.max(spots.get(owner.id)!.row, beside);
      put(gap.id, "gap", 6, row);
      beside = row + 1;
    }
  }

  // 4: requirements in posting order, each level with the first point that answers it, pushed down
  // until nothing overlaps. The ones nothing answers stack at the bottom of the column.
  const requirements = graph.nodes.filter((n) => n.kind === "requirement").sort(byPlace);
  const answers = (id: string) =>
    graph.edges
      .filter((e) => e.relation === "addresses" && e.target === id && spots.has(e.source))
      .map((e) => spots.get(e.source)!.row);
  let floor = 0;
  for (const requirement of requirements.filter((r) => answers(r.id).length > 0)) {
    const row = Math.max(Math.min(...answers(requirement.id)), floor);
    put(requirement.id, "requirement", 4, row);
    floor = row + 1;
  }
  for (const requirement of requirements.filter((r) => answers(r.id).length === 0)) {
    const row = Math.max(floor, bands);
    put(requirement.id, "requirement", 4, row);
    floor = row + 1;
  }

  // 5: a source stands at the mean height of the support that quotes it, pushed down in source
  // order. A source nothing quotes goes to the bottom of its column.
  const quotes = (sourceId: string) =>
    graph.nodes
      .filter((n) => n.kind === "evidence" && n.quote?.source_id === sourceId && spots.has(n.id))
      .map((n) => spots.get(n.id)!.row);
  let below = 0;
  for (const source of graph.sources.filter((s) => quotes(s.id).length > 0)) {
    const rows = quotes(source.id);
    const row = Math.max(rows.reduce((sum, r) => sum + r, 0) / rows.length, below);
    put(source.id, "source", 0, row);
    below = row + 1;
  }
  for (const source of graph.sources.filter((s) => quotes(s.id).length === 0)) {
    put(source.id, "source", 0, below);
    below += 1;
  }

  // The columns that hold something sit side by side: an email has no sub-points and no requirements.
  const used = [...new Set([...spots.values()].map((s) => s.column))].sort((a, b) => a - b);
  const xOf = (column: MapColumn) => {
    let x = 0;
    for (let i = 0; i < used.indexOf(column); i += 1) {
      x += NODE_W + (used[i] === 0 && used[i + 1] === 1 ? QUOTE_GAP : COL_GAP);
    }
    return x;
  };

  const nodes: MapNodeSpec[] = listed.map((id) => {
    const spot = spots.get(id)!;
    return {
      id,
      kind: spot.kind,
      column: spot.column,
      row: spot.row,
      x: xOf(spot.column),
      y: rowY(spot.row),
      width: NODE_W,
      height: NODE_H,
      unplaced: false,
    };
  });

  // 6: whatever is not connected, in one row below everything, under its caption. A node the walk
  // above did not reach is shown here too, so the map always draws every node.
  const rest = graph.nodes.filter((n) => !spots.has(n.id));
  let caption: MapCaption | null = null;
  if (rest.length > 0) {
    const lastRow = Math.max(...nodes.map((n) => n.row), 0);
    const row = lastRow + 1;
    caption = { x: 0, y: rowY(row) + 4, text: CONNECT_COPY.heading };
    rest.forEach((node, i) => {
      nodes.push({
        id: node.id,
        kind: node.kind as MapKind,
        column: node.kind === "evidence" ? 1 : node.kind === "gap" ? 1 : 3,
        row,
        x: i * COL_PITCH,
        y: rowY(row) + CAPTION_H,
        width: NODE_W,
        height: NODE_H,
        unplaced: true,
      });
    });
  }

  // Edges come from the graph's relations, and a quote edge from each quoted piece of support.
  const at = new Map(nodes.map((n) => [n.id, n]));
  const sideOf = (a: MapNodeSpec, b: MapNodeSpec): [MapSide, MapSide] => {
    if (a.x < b.x) return ["r", "l"];
    if (a.x > b.x) return ["l", "r"];
    return a.y <= b.y ? ["b", "t"] : ["t", "b"];
  };
  const edges: MapEdgeSpec[] = [];
  const draw = (
    id: string,
    source: string,
    target: string,
    relation: MapRelation,
    thread: number | null,
    label: string | null,
  ) => {
    const from = at.get(source);
    const to = at.get(target);
    if (!from || !to) return;
    const [sourceHandle, targetHandle] = sideOf(from, to);
    edges.push({
      id,
      source,
      target,
      relation,
      thread,
      label,
      sourceHandle,
      targetHandle,
      description: `${nameOf(view, source)} ${MAP_COPY.relation[relation]} ${nameOf(view, target)}`,
    });
  };
  for (const edge of graph.edges) {
    const owner = edge.relation === "supports" ? edge.target : edge.relation === "addresses" ? edge.source : null;
    // A point's link to the main point has no thread at its target; it takes the point's own, so it is drawn.
    const thread =
      owner === null ? null : (threadOf(view, owner) ?? (edge.relation === "supports" ? threadOf(view, edge.source) : null));
    draw(edge.id, edge.source, edge.target, edge.relation, thread, null);
  }
  for (const node of graph.nodes) {
    if (node.kind !== "evidence" || !node.quote) continue;
    const label = node.quote.exact.split(/\s+/).filter(Boolean).slice(0, 4).join(" ");
    draw(`quote:${node.quote.source_id}:${node.id}`, node.quote.source_id, node.id, "quote", null, label);
  }

  return { nodes, edges, caption };
}
