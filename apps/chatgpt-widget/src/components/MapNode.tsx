import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { MAP_COPY, MAP_UI, NAMES, ROLE_COPY } from "../copy";
import type { MapKind } from "../lib/mapLayout";
import type { MapInfo, Place } from "../state/mapSelectors";
import { threadColour } from "../state/selectors";
import { SupportMap } from "../viz/SupportMap";
import { useBoard } from "./BoardContext";
import { moveItems, moveUnderItems, RowMenu, type MenuItem } from "./RowMenu";

export type MapNodeData = {
  info: MapInfo;
  place: Place | null;
  /** The draft has sentences from this node: "Show in the draft" has something to show. */
  written: boolean;
  /** "Remove" asks first, in the strip under the map. */
  onRemove: (id: string) => void;
};

export type MapFlowNode = Node<MapNodeData, "wg">;

/** Which nodes a link can be dragged from or to: support, points and requirements (8.3). */
const LINKABLE: ReadonlySet<MapKind> = new Set(["evidence", "point", "requirement"]);

const SIDES = [
  [Position.Left, "l"],
  [Position.Right, "r"],
  [Position.Top, "t"],
  [Position.Bottom, "b"],
] as const;

/** The same menu the board's rows have, for the entries a map node can honour. */
export function useNodeItems({ info, place, written, onRemove }: MapNodeData): MenuItem[] {
  const { actions, rows } = useBoard();
  const { id, kind } = info;
  const items: MenuItem[] = [];
  if (written) items.push({ label: NAMES.showInDraft, onSelect: () => void actions.traceNode(id) });
  if (info.suggested) items.push({ label: NAMES.confirm, onSelect: () => void actions.confirm(id) });
  if (place) items.push(...moveItems(place.siblings, id, actions));
  if (kind === "point" && place?.nested) {
    items.push({
      label: NAMES.makeTopLevel,
      onSelect: () => void actions.move({ op: "move", id, to: rows.main.id }),
    });
  }
  if (kind === "evidence") items.push(...moveUnderItems(rows, id, actions));
  if (kind === "point") {
    items.push(
      info.parked
        ? { label: NAMES.putBack, onSelect: () => void actions.setRole(id, "auto") }
        : { label: ROLE_COPY.omit.label, onSelect: () => void actions.setRole(id, "omit") },
    );
  }
  if (kind === "point" || kind === "evidence") items.push({ label: NAMES.remove, onSelect: () => onRemove(id) });
  return items;
}

// One node of the map: a fixed-size card. Its words stop at three lines; the whole text is in the strip
// under the map. The xyflow wrapper around it is the focus stop, so everything inside is a pointer
// affordance only (`nodrag nopan` keeps a press on the menu from dragging the node).
function MapNodeView({ data }: NodeProps<MapFlowNode>) {
  const { info } = data;
  const items = useNodeItems(data);
  const linkable = LINKABLE.has(info.kind);
  return (
    <div
      className="wg-mapnode"
      data-kind={info.kind}
      data-status={info.status ?? undefined}
      data-suggested={info.suggested || undefined}
      data-unsent={info.unsent || undefined}
      data-parked={info.parked || undefined}
      style={{ "--wg-row-colour": threadColour(info.thread) } as React.CSSProperties}
    >
      {SIDES.map(([position, id]) => (
        <Handle
          key={id}
          id={id}
          type="source"
          position={position}
          isConnectableStart={linkable}
          className="wg-maphandle"
        />
      ))}
      {/* The whole card is a landing place while a link is dragged (map.css switches it on); never a start. */}
      <Handle id="body" type="source" position={Position.Left} isConnectableStart={false} className="wg-mapdrop" />
      <p className="wg-mapnode-kind">{MAP_COPY.kind[info.kind]}</p>
      {info.kind === "gap" ? (
        <>
          <p className="wg-mapnode-text wg-mapnode-label">{info.text}</p>
          <p className="wg-mapnode-line">{info.question}</p>
        </>
      ) : (
        <>
          <p className="wg-mapnode-text">{info.text}</p>
          <p className="wg-mapnode-line">
            {info.kind === "point" && <span className="wg-mapnode-becomes">{NAMES.becomes} </span>}
            {info.line}
            {info.support && (
              <span className="wg-mapnode-marks">
                <SupportMap support={info.support} />
                <span>{info.supportWords}</span>
              </span>
            )}
          </p>
        </>
      )}
      {items.length > 0 && (
        <div className="wg-mapnode-menu nodrag nopan">
          <RowMenu id={info.id} label={MAP_UI.moreActions(info.text)} items={items} />
        </div>
      )}
    </div>
  );
}

export const MapNodeCard = memo(MapNodeView);
