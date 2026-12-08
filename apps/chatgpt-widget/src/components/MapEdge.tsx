import { BaseEdge, getBezierPath, type Edge, type EdgeProps } from "@xyflow/react";
import type { MapRelation } from "../lib/mapLayout";
import { threadColour } from "../state/selectors";

export type MapEdgeData = { relation: MapRelation; thread: number | null; label: string | null };
export type MapFlowEdge = Edge<MapEdgeData, "wg">;

// One link. What it is shows three ways at once, so colour never carries it alone: `supports` takes its
// thread's colour, `needs` is dashed, `addresses` is neutral with an arrow, and a quote is thin and grey
// with the first words of the quote on it. A screen reader gets the edge's own aria-label (both ends and
// the relation), set by the layout.
export function MapEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps<MapFlowEdge>) {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, sourcePosition, targetX, targetY, targetPosition });
  const relation = data?.relation ?? "supports";
  const arrow = `wg-arrow-${id.replace(/[^A-Za-z0-9_-]/g, "_")}`;
  return (
    <>
      {relation === "addresses" && (
        <defs>
          <marker id={arrow} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto">
            <path className="wg-maparrow" d="M0 0 L10 5 L0 10 z" />
          </marker>
        </defs>
      )}
      <BaseEdge
        id={id}
        path={path}
        labelX={labelX}
        labelY={labelY}
        label={data?.label ?? undefined}
        labelShowBg
        labelBgPadding={[4, 2]}
        labelBgBorderRadius={3}
        markerEnd={relation === "addresses" ? `url(#${arrow})` : undefined}
        interactionWidth={44}
        className={`wg-edge wg-edge-${relation}`}
        style={relation === "supports" && data?.thread != null ? { stroke: threadColour(data.thread) } : undefined}
      />
    </>
  );
}
