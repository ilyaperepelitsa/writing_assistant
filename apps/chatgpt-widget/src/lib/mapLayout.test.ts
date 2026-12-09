import type { BoardView } from "@writing-assistant/contracts";
import { describe, expect, it } from "vitest";
import email from "../state/fixtures/email-board.json";
import letter from "../state/fixtures/letter-board.json";
import { COL_GAP, layoutMap, NODE_H, NODE_W, QUOTE_GAP } from "./mapLayout";

const EMAIL = email as unknown as BoardView;
const LETTER = letter as unknown as BoardView;

const idsOf = (view: BoardView) => [...view.graph.nodes.map((n) => n.id), ...view.graph.sources.map((s) => s.id)];

/** The board as the server would send it with some edges gone and those nodes unplaced. */
function without(view: BoardView, gone: (e: BoardView["graph"]["edges"][number]) => boolean, unplaced: string[]): BoardView {
  return {
    ...view,
    graph: { ...view.graph, edges: view.graph.edges.filter((e) => !gone(e)) },
    outline: { ...view.outline, unplaced },
  } as BoardView;
}

describe("layoutMap", () => {
  it("places one node per graph node and per source, once each", () => {
    for (const view of [EMAIL, LETTER]) {
      const placed = layoutMap(view).nodes.map((n) => n.id);
      expect([...placed].sort()).toEqual([...idsOf(view)].sort());
      expect(new Set(placed).size).toBe(placed.length);
    }
  });

  it("puts every node of the email in its column", () => {
    const column = Object.fromEntries(layoutMap(EMAIL).nodes.map((n) => [n.id, n.column]));
    expect(column).toEqual({
      src_628c71be1161: 0,
      ev_bdb0a361d7d5: 1,
      ev_db5d3487a371: 1,
      ev_77a2652e56eb: 1,
      gap_80a79cfa0e26: 1,
      pt_5dd60ed619f4: 3,
      pt_ed0ce401cb56: 3,
      pt_d33fdd1d3346: 3,
      mp_dca09f0fd5a8: 5,
      ask_b6b830741ef2: 5,
      gap_d5a7f36422cd: 6,
    });
  });

  it("puts every node of the cover letter in its column", () => {
    const column = Object.fromEntries(layoutMap(LETTER).nodes.map((n) => [n.id, n.column]));
    expect(column).toEqual({
      src_3e8902b5e491: 0,
      src_19031154b982: 0,
      ev_723cd7187055: 1,
      ev_fe07f9888578: 1,
      ev_15bb0c7c0110: 1,
      ev_2f2b046b6369: 1,
      ev_f345ff27f3f9: 1,
      pt_6e807079c904: 3,
      pt_d12beb5a5224: 3,
      rq_1130ec88ebe8: 4,
      rq_f4707bf46be0: 4,
      rq_d05d437057f7: 4,
      mp_3ce81c832e26: 5,
      ask_d7eae6815f0f: 5,
      gap_56997b68b94e: 6,
    });
  });

  it("gives nodes of one column one x, and later columns a larger one", () => {
    for (const view of [EMAIL, LETTER]) {
      const byColumn = new Map<number, Set<number>>();
      for (const n of layoutMap(view).nodes) {
        byColumn.set(n.column, (byColumn.get(n.column) ?? new Set()).add(n.x));
      }
      const columns = [...byColumn.keys()].sort((a, b) => a - b);
      for (const c of columns) expect(byColumn.get(c)?.size).toBe(1);
      const xs = columns.map((c) => [...(byColumn.get(c) ?? [])][0]);
      expect(xs).toEqual([...xs].sort((a, b) => a - b));
      expect(new Set(xs).size).toBe(xs.length);
    }
  });

  it("leaves no two node rectangles overlapping", () => {
    for (const view of [EMAIL, LETTER, without(EMAIL, (e) => e.source === "pt_d33fdd1d3346", ["pt_d33fdd1d3346"])]) {
      const nodes = layoutMap(view).nodes;
      for (const [i, a] of nodes.entries()) {
        for (const b of nodes.slice(i + 1)) {
          const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
          expect(apart, `${a.id} and ${b.id}`).toBe(true);
        }
      }
    }
  });

  it("gives every node the token width and height", () => {
    for (const n of layoutMap(LETTER).nodes) {
      expect(n.width).toBe(NODE_W);
      expect(n.height).toBe(NODE_H);
    }
  });

  it("keeps the columns a node's width plus the gap apart", () => {
    const nodes = layoutMap(EMAIL).nodes;
    const source = nodes.find((n) => n.kind === "source");
    const evidence = nodes.find((n) => n.kind === "evidence");
    const point = nodes.find((n) => n.kind === "point");
    expect(point!.x - evidence!.x).toBe(NODE_W + COL_GAP);
  });

  it("leaves room between a source and its quotes for the words on the link", () => {
    const nodes = layoutMap(EMAIL).nodes;
    const source = nodes.find((n) => n.kind === "source");
    const evidence = nodes.find((n) => n.kind === "evidence");
    expect(evidence!.x - (source!.x + NODE_W)).toBe(QUOTE_GAP);
    expect(QUOTE_GAP).toBeGreaterThan(COL_GAP);
  });

  it("changes no position when a node's text changes", () => {
    const before = layoutMap(EMAIL);
    const long = "A much longer wording that would have run to a great many more lines on the map. ".repeat(6);
    const edited = {
      ...EMAIL,
      graph: {
        ...EMAIL.graph,
        nodes: EMAIL.graph.nodes.map((n) => (n.id === "ev_bdb0a361d7d5" ? { ...n, text: long } : n)),
      },
    } as BoardView;
    const after = layoutMap(edited);
    // Only the words of an edge's description follow the text; every position stays.
    const placed = (l: ReturnType<typeof layoutMap>) => ({
      nodes: l.nodes,
      caption: l.caption,
      edges: l.edges.map(({ description: _words, ...rest }) => rest),
    });
    expect(placed(after)).toEqual(placed(before));
    expect(after.edges.map((e) => e.description)).not.toEqual(before.edges.map((e) => e.description));
  });

  it("is the same twice", () => {
    expect(layoutMap(LETTER)).toEqual(layoutMap(LETTER));
  });

  it("gives each top-level point a band, in the order of the points", () => {
    const rows = Object.fromEntries(layoutMap(EMAIL).nodes.map((n) => [n.id, n.row]));
    expect(rows.pt_5dd60ed619f4).toBeLessThan(rows.pt_ed0ce401cb56);
    expect(rows.pt_ed0ce401cb56).toBeLessThan(rows.pt_d33fdd1d3346);
    // A's two pieces of support are on A's band, one row each, the direct evidence first.
    expect(rows.ev_bdb0a361d7d5).toBe(0);
    expect(rows.ev_db5d3487a371).toBe(1);
    // B's support and its missing detail follow, then C has a band with nothing in it.
    expect(rows.ev_77a2652e56eb).toBe(2);
    expect(rows.gap_80a79cfa0e26).toBe(3);
    expect(rows.pt_d33fdd1d3346).toBe(4);
  });

  it("centres a point on its band and the main point on all the bands", () => {
    const rows = Object.fromEntries(layoutMap(EMAIL).nodes.map((n) => [n.id, n.row]));
    expect(rows.pt_5dd60ed619f4).toBe(0.5);
    expect(rows.pt_ed0ce401cb56).toBe(2.5);
    expect(rows.mp_dca09f0fd5a8).toBe(2);
  });

  it("sets the ask below the last band, and a gap of the ask beside it", () => {
    const nodes = Object.fromEntries(layoutMap(EMAIL).nodes.map((n) => [n.id, n]));
    expect(nodes.ask_b6b830741ef2.row).toBe(5);
    expect(nodes.gap_d5a7f36422cd.row).toBe(nodes.ask_b6b830741ef2.row);
  });

  it("sets each source level with the support that quotes it", () => {
    const nodes = Object.fromEntries(layoutMap(EMAIL).nodes.map((n) => [n.id, n]));
    // The email's one source backs three pieces of support, on rows 0, 1 and 2.
    expect(nodes.src_628c71be1161.row).toBe(1);
  });

  it("puts a requirement level with the first point that answers it, and unanswered ones last", () => {
    const rows = Object.fromEntries(layoutMap(LETTER).nodes.map((n) => [n.id, n.row]));
    expect(rows.rq_1130ec88ebe8).toBe(rows.pt_6e807079c904);
    expect(rows.rq_f4707bf46be0).toBe(rows.pt_d12beb5a5224);
    expect(rows.rq_d05d437057f7).toBeGreaterThan(rows.rq_f4707bf46be0);
    expect(rows.rq_d05d437057f7).toBeGreaterThanOrEqual(rows.ask_d7eae6815f0f);
  });

  it("puts an unused source at the bottom of its column", () => {
    const view = {
      ...EMAIL,
      graph: {
        ...EMAIL.graph,
        sources: [...EMAIL.graph.sources, { ...EMAIL.graph.sources[0], id: "src_unused", label: "Old note" }],
      },
    } as BoardView;
    const nodes = Object.fromEntries(layoutMap(view).nodes.map((n) => [n.id, n]));
    expect(nodes.src_unused.row).toBeGreaterThan(nodes.src_628c71be1161.row);
    expect(nodes.src_unused.column).toBe(0);
  });

  it("puts an unplaced node in one row below everything, under a caption", () => {
    const view = without(EMAIL, (e) => e.source === "pt_d33fdd1d3346", ["pt_d33fdd1d3346"]);
    const { nodes, caption } = layoutMap(view);
    const away = nodes.find((n) => n.id === "pt_d33fdd1d3346")!;
    const rest = nodes.filter((n) => n.id !== away.id);
    expect(away.unplaced).toBe(true);
    expect(rest.every((n) => !n.unplaced)).toBe(true);
    expect(away.row).toBeGreaterThan(Math.max(...rest.map((n) => n.row)));
    expect(away.y).toBeGreaterThan(Math.max(...rest.map((n) => n.y + n.height)));
    expect(caption).not.toBeNull();
    expect(caption!.text).toBe("Not connected");
    expect(caption!.y).toBeLessThan(away.y);
    expect(caption!.y).toBeGreaterThan(Math.max(...rest.map((n) => n.y + n.height)) - 1);
  });

  it("draws support for the ask and the main point in the support column, level with the ask, not as unconnected", () => {
    const view = structuredClone(EMAIL);
    const ask = view.graph.nodes.find((n) => n.kind === "ask")!;
    const main = view.graph.nodes.find((n) => n.kind === "main_point")!;
    const like = view.graph.nodes.find((n) => n.kind === "evidence")!;
    for (const [id, owner] of [["ev_for_ask", ask.id], ["ev_for_main", main.id]] as const) {
      view.graph.nodes.push({ ...structuredClone(like), id, text: `Backs ${owner}.`, quote: null, basis: "stated" });
      view.graph.edges.push({ id: `e_${id}`, source: id, target: owner, relation: "supports" } as never);
    }
    const { nodes, caption } = layoutMap(view);
    const at = Object.fromEntries(nodes.map((n) => [n.id, n]));
    expect(caption).toBeNull();
    for (const id of ["ev_for_ask", "ev_for_main"]) {
      expect(at[id].unplaced).toBe(false);
      expect(at[id].column).toBe(1);
      expect(at[id].row).toBeGreaterThanOrEqual(at[ask.id].row);
    }
    const spots = nodes.map((n) => `${n.column}:${n.row}`);
    expect(new Set(spots).size).toBe(spots.length);
  });

  it("has no caption when everything is connected", () => {
    expect(layoutMap(EMAIL).caption).toBeNull();
  });

  it("lists the nodes in outline order: the main point, each point and what backs it, then the ask", () => {
    const ids = layoutMap(EMAIL).nodes.map((n) => n.id);
    expect(ids.slice(0, 5)).toEqual([
      "mp_dca09f0fd5a8",
      "pt_5dd60ed619f4",
      "ev_bdb0a361d7d5",
      "ev_db5d3487a371",
      "pt_ed0ce401cb56",
    ]);
    expect(ids.indexOf("ask_b6b830741ef2")).toBeGreaterThan(ids.indexOf("pt_d33fdd1d3346"));
    expect(ids.at(-1)).toBe("src_628c71be1161");
  });
});

describe("layoutMap edges", () => {
  it("draws one edge per relation of the graph", () => {
    for (const view of [EMAIL, LETTER]) {
      const edges = layoutMap(view).edges;
      for (const relation of ["supports", "addresses", "leads_to", "needs"] as const) {
        expect(edges.filter((e) => e.relation === relation).length).toBe(
          view.graph.edges.filter((e) => e.relation === relation).length,
        );
      }
    }
  });

  it("draws one answered edge per answered requirement of the cover letter", () => {
    const answered = Object.entries(LETTER.status).filter(([, s]) => s === "answered");
    expect(layoutMap(LETTER).edges.filter((e) => e.relation === "addresses").length).toBe(answered.length);
  });

  it("derives a quote edge from each quoted piece of support, labelled with the first four words quoted", () => {
    const quoted = EMAIL.graph.nodes.filter((n) => n.basis === "quoted" && n.quote);
    const edges = layoutMap(EMAIL).edges.filter((e) => e.relation === "quote");
    expect(edges).toHaveLength(quoted.length);
    const first = edges.find((e) => e.target === "ev_db5d3487a371");
    expect(first).toMatchObject({ source: "src_628c71be1161", label: "the ledger fix ships" });
  });

  it("draws no quote edge for words the writer typed or ChatGPT suggested", () => {
    const edges = layoutMap(LETTER).edges.filter((e) => e.relation === "quote");
    expect(edges.some((e) => e.target === "ev_f345ff27f3f9")).toBe(false);
  });

  it("gives a supports edge the thread of its point", () => {
    const edge = layoutMap(EMAIL).edges.find((e) => e.target === "pt_ed0ce401cb56" && e.source === "ev_77a2652e56eb");
    expect(edge?.thread).toBe(2);
  });

  it("gives a point's link to the main point the point's thread, so it is drawn", () => {
    const main = EMAIL.graph.nodes.find((n) => n.kind === "main_point")!;
    const links = layoutMap(EMAIL).edges.filter((e) => e.relation === "supports" && e.target === main.id);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      const point = EMAIL.graph.nodes.find((n) => n.id === link.source)!;
      expect(link.thread).toBe(point.thread);
      expect(link.thread).not.toBeNull();
    }
  });

  it("joins the right sides: left to right when the target is further right", () => {
    const edges = layoutMap(EMAIL).edges;
    const supports = edges.find((e) => e.id === EMAIL.graph.edges.find((g) => g.source === "ev_bdb0a361d7d5")!.id);
    expect(supports).toMatchObject({ sourceHandle: "r", targetHandle: "l" });
    // A gap hangs to the left of its point: the edge leaves the point's left side.
    const needs = edges.find((e) => e.relation === "needs" && e.target === "gap_80a79cfa0e26");
    expect(needs).toMatchObject({ sourceHandle: "l", targetHandle: "r" });
    // The main point leads to the ask straight down.
    const leads = edges.find((e) => e.relation === "leads_to");
    expect(leads).toMatchObject({ sourceHandle: "b", targetHandle: "t" });
  });

  it("names both ends of every edge, so a screen reader is not left with colour", () => {
    const text = (id: string, view: BoardView) =>
      view.graph.nodes.find((n) => n.id === id)?.text ?? view.graph.sources.find((s) => s.id === id)?.label ?? "";
    for (const edge of layoutMap(EMAIL).edges) {
      expect(edge.description).toContain(text(edge.source, EMAIL).slice(0, 20));
      expect(edge.description).toContain(text(edge.target, EMAIL).slice(0, 20));
    }
  });

  it("joins only nodes that exist on the map", () => {
    for (const view of [EMAIL, LETTER]) {
      const { nodes, edges } = layoutMap(view);
      const ids = new Set(nodes.map((n) => n.id));
      for (const e of edges) {
        expect(ids.has(e.source), e.id).toBe(true);
        expect(ids.has(e.target), e.id).toBe(true);
      }
    }
  });
});
