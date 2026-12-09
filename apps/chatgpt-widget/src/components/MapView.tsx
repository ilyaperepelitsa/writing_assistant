import {
  Background,
  ConnectionMode,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/base.css";
import { useCallback, useEffect, useMemo, useState } from "react";
import { MAP_COPY, MAP_UI, NAMES, removePointLine, REMOVE_SUPPORT_LINE } from "../copy";
import { layoutMap, NODE_H, NODE_W } from "../lib/mapLayout";
import { mapInfo, mapNodeLabel, placeOf, type MapInfo } from "../state/mapSelectors";
import { sentencesForNode } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { ConfirmInline } from "./ConfirmInline";
import { InlineEditor } from "./InlineEditor";
import { MapEdge, type MapFlowEdge } from "./MapEdge";
import { MapNodeCard, type MapFlowNode } from "./MapNode";
import { FIT, MapToolbar } from "./MapToolbar";

const NODE_TYPES: NodeTypes = { wg: MapNodeCard as NodeTypes[string], caption: Caption as NodeTypes[string] };
const EDGE_TYPES: EdgeTypes = { wg: MapEdge as EdgeTypes[string] };

/** The words "Not connected" over the row of nodes that hang from nothing. */
function Caption({ data }: { data: { text: string } }) {
  return <p className="wg-mapcaption">{data.text}</p>;
}

/** The links a "Disconnect" can undo: the writer's own `supports` and `addresses`. */
const UNDOABLE = new Set(["supports", "addresses"]);

// Everything below the pointer: the writer's last pick is `ui.node`, so a node picked on the board is the
// picked node here, and the other way round (8.3).
export function MapView() {
  const { view, actions, ui, rows, remember } = useBoard();
  const layout = useMemo(() => layoutMap(view), [view]);
  const infos = useMemo(() => mapInfo(view, ui.pending), [view, ui.pending]);
  const [dragged, setDragged] = useState<Record<string, { x: number; y: number }>>({});
  const [edgeId, setEdgeId] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  // A link is being dragged: every card becomes a place to drop it, not only the dots on its sides.
  const [connecting, setConnecting] = useState(false);

  // A node that is gone, or a link that is gone, cannot stay picked.
  useEffect(() => {
    if (edgeId && !layout.edges.some((e) => e.id === edgeId)) setEdgeId(null);
    if (removing && !infos.has(removing)) setRemoving(null);
  }, [layout, infos, edgeId, removing]);

  const written = useMemo(() => {
    const ids = new Set<string>();
    for (const spec of layout.nodes) if (sentencesForNode(view, spec.id).length > 0) ids.add(spec.id);
    return ids;
  }, [layout, view]);

  const nodes = useMemo(() => {
    const out: Node[] = layout.nodes.map((spec): MapFlowNode => {
      const info = infos.get(spec.id) as MapInfo;
      return {
        id: spec.id,
        type: "wg",
        position: dragged[spec.id] ?? ui.mapPositions[spec.id] ?? { x: spec.x, y: spec.y },
        width: spec.width,
        height: spec.height,
        selected: ui.node === spec.id,
        ariaLabel: mapNodeLabel(info),
        ariaRole: "group",
        domAttributes: { "data-wg-focus": spec.id } as never,
        data: {
          info,
          place: placeOf(rows, spec.id),
          written: written.has(spec.id),
          onRemove: (id: string) => {
            setEditing(null);
            setRemoving(id);
            actions.pickNode(id);
          },
        },
      };
    });
    if (layout.caption) {
      out.push({
        id: "wg-caption",
        type: "caption",
        position: { x: layout.caption.x, y: layout.caption.y },
        data: { text: layout.caption.text },
        draggable: false,
        selectable: false,
        focusable: false,
        connectable: false,
      });
    }
    return out;
  }, [layout, infos, dragged, ui.mapPositions, ui.node, rows, written, actions]);

  const edges = useMemo(
    () =>
      layout.edges.map(
        (spec): MapFlowEdge => ({
          id: spec.id,
          type: "wg",
          source: spec.source,
          target: spec.target,
          sourceHandle: spec.sourceHandle,
          targetHandle: spec.targetHandle,
          selected: edgeId === spec.id,
          ariaLabel: spec.description,
          data: { relation: spec.relation, thread: spec.thread, label: spec.label },
        }),
      ),
    [layout, edgeId],
  ) as Edge[];

  const picked = ui.node ? (infos.get(ui.node) ?? null) : null;
  const pickedEdge = edgeId ? (layout.edges.find((e) => e.id === edgeId) ?? null) : null;

  const pickNode = useCallback(
    (id: string | null) => {
      setEdgeId(null);
      if (id !== ui.node) {
        setEditing(null);
        setRemoving(null);
      }
      actions.pickNode(id);
    },
    [actions, ui.node],
  );

  const disconnect = (id: string) => {
    setEdgeId(null);
    void actions.disconnect(id);
  };

  // xyflow's own arrow-key and Delete handling is off; these are the keys the map answers to. They act on
  // the node or link that has focus, never on a field or button inside it.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    const node = target.classList.contains("react-flow__node") ? target : null;
    const edge = target.classList.contains("react-flow__edge") ? target : null;
    if (!node && !edge) return;
    const id = (node ?? edge)?.getAttribute("data-id") ?? "";
    if (node) {
      const info = infos.get(id);
      if (!info) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        pickNode(id);
        if (event.key === "Enter" && info.editable) setEditing(id);
      } else if ((event.key === "F10" && event.shiftKey) || event.key === "ContextMenu") {
        event.preventDefault();
        node.querySelector<HTMLElement>(".wg-mapnode-menu button")?.click();
      } else if (event.key === "Delete" || event.key === "Backspace") {
        if (info.kind === "point" || info.kind === "evidence") {
          event.preventDefault();
          pickNode(id);
          setRemoving(id);
        }
      }
    } else {
      const spec = layout.edges.find((e) => e.id === id);
      if (!spec) return;
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        setEdgeId(id);
        actions.pickNode(null);
      } else if ((event.key === "Delete" || event.key === "Backspace") && UNDOABLE.has(spec.relation)) {
        event.preventDefault();
        disconnect(id);
      }
    }
  };

  return (
    <ReactFlowProvider>
    <section className="wg-map" aria-label={MAP_UI.label} onKeyDown={onKeyDown}>
      <MapToolbar />
      <div
        className="wg-mapcanvas"
        data-connecting={connecting || undefined}
        style={{ "--map-node-w": `${NODE_W}px`, "--map-node-h": `${NODE_H}px` } as React.CSSProperties}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          connectionMode={ConnectionMode.Loose}
          fitView
          fitViewOptions={FIT}
          minZoom={FIT.minZoom}
          maxZoom={1.5}
          nodesFocusable
          edgesFocusable
          disableKeyboardA11y
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          zoomOnDoubleClick={false}
          nodeDragThreshold={4}
          proOptions={{ hideAttribution: true }}
          onNodeClick={(_, node) => node.type === "wg" && pickNode(node.id)}
          onNodeDoubleClick={(_, node) => {
            const info = infos.get(node.id);
            if (node.type !== "wg" || !info) return;
            pickNode(node.id);
            if (info.editable) setEditing(node.id);
          }}
          onNodeDrag={(_, node) => setDragged((now) => ({ ...now, [node.id]: node.position }))}
          onNodeDragStop={(_, node) => {
            actions.moveNode(node.id, node.position);
            setDragged((now) => {
              const { [node.id]: _gone, ...rest } = now;
              return rest;
            });
          }}
          onConnectStart={() => setConnecting(true)}
          onConnectEnd={() => setConnecting(false)}
          onConnect={(connection) => void actions.connect(connection.source, connection.target)}
          onEdgeClick={(_, edge) => {
            setEdgeId(edge.id);
            actions.pickNode(null);
          }}
          onPaneClick={() => {
            setEdgeId(null);
            actions.pickNode(null);
          }}
        >
          <Background gap={24} size={1} />
          <Reveal id={ui.node} />
          <Refit />
        </ReactFlow>
      </div>
      <div className="wg-mapdetail" role="region" aria-label={MAP_UI.detail} aria-live="polite">
        {pickedEdge ? (
          <>
            <p className="wg-mapdetail-text">{MAP_UI.edgePicked(pickedEdge.description)}</p>
            {UNDOABLE.has(pickedEdge.relation) && (
              <button type="button" className="wg-button" onClick={() => disconnect(pickedEdge.id)}>
                {MAP_UI.disconnect}
              </button>
            )}
          </>
        ) : picked ? (
          <Detail
            info={picked}
            editing={editing === picked.id || ui.unsent.some((e) => e.id === picked.id)}
            removing={removing === picked.id}
            pieces={placeOf(rows, picked.id)?.pieces ?? 0}
            onClose={() => setEditing(null)}
            onRemove={() => {
              const id = picked.id;
              setRemoving(null);
              remember(id);
              void actions.remove(id);
            }}
            onKeep={() => setRemoving(null)}
          />
        ) : (
          <p className="wg-mapdetail-text wg-mapdetail-empty">{MAP_UI.nothingPicked}</p>
        )}
      </div>
    </section>
    </ReactFlowProvider>
  );
}

/** When the panel changes size (the host widens it, the window is resized), fits the whole map again, as Fit does. */
function Refit() {
  const flow = useReactFlow();
  useEffect(() => {
    const el = document.querySelector<HTMLElement>(".wg-mapcanvas");
    if (!el || typeof ResizeObserver === "undefined") return;
    let seen: { w: number; h: number } | null = null;
    let frame = 0;
    const watch = new ResizeObserver(([entry]) => {
      const { width: w, height: h } = entry.contentRect;
      if (w === 0 || h === 0) return;
      const moved = seen !== null && (Math.abs(w - seen.w) > 8 || Math.abs(h - seen.h) > 8);
      if (seen === null || moved) seen = { w, h };
      if (!moved) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => void flow.fitView(FIT));
    });
    watch.observe(el);
    return () => {
      watch.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [flow]);
  return null;
}

/** Brings the picked node into view when the map opens, if the fit left it out. Pans only; the zoom stays. */
function Reveal({ id }: { id: string | null }) {
  const flow = useReactFlow();
  useEffect(() => {
    if (!id) return;
    const frame = requestAnimationFrame(() => {
      const node = flow.getNode(id);
      const el = document.querySelector<HTMLElement>(".wg-mapcanvas");
      if (!node || !el) return;
      const { x, y, zoom } = flow.getViewport();
      const left = node.position.x * zoom + x;
      const top = node.position.y * zoom + y;
      const inside =
        left >= 0 && top >= 0 && left + NODE_W * zoom <= el.clientWidth && top + NODE_H * zoom <= el.clientHeight;
      if (!inside) void flow.setCenter(node.position.x + NODE_W / 2, node.position.y + NODE_H / 2, { zoom, duration: 0 });
    });
    return () => cancelAnimationFrame(frame);
    // Only when the map opens or a different node is picked; a drag or a board update leaves the view alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return null;
}

type DetailProps = {
  info: MapInfo;
  editing: boolean;
  removing: boolean;
  pieces: number;
  onClose: () => void;
  onRemove: () => void;
  onKeep: () => void;
};

/** The whole of the picked node, which the card cuts at three lines; the words can be changed here. */
function Detail({ info, editing, removing, pieces, onClose, onRemove, onKeep }: DetailProps) {
  const { actions } = useBoard();
  return (
    <>
      <p className="wg-mapdetail-kind">{MAP_COPY.kind[info.kind]}</p>
      {info.editable ? (
        <InlineEditor
          id={info.id}
          text={info.text}
          label={MAP_UI.editNode(info.text)}
          startEditing={editing}
          onClose={onClose}
          onSave={(raw) => void actions.edit(info.id, raw)}
        />
      ) : (
        <p className="wg-mapdetail-text">{info.text}</p>
      )}
      {(info.question ?? info.line) && <p className="wg-mapdetail-line">{info.question ?? info.line}</p>}
      {info.supportWords && <p className="wg-mapdetail-line">{info.supportWords}</p>}
      {removing && (
        <ConfirmInline
          question={info.kind === "point" ? removePointLine(pieces) : REMOVE_SUPPORT_LINE}
          onKeep={onKeep}
          onConfirm={onRemove}
        />
      )}
      {info.suggested && !removing && (
        <button type="button" className="wg-button" onClick={() => void actions.confirm(info.id)}>
          {NAMES.confirm}
        </button>
      )}
    </>
  );
}
