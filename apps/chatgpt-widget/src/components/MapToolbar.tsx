import { useReactFlow } from "@xyflow/react";
import { MAP_UI } from "../copy";
import { useBoard } from "./BoardContext";

/**
 * Fit shows the whole map, however many columns it has. A node's words are small then (the strip under the map
 * has them whole, and zooming brings them back); the floor only stops a map of dots at an absurd size.
 */
export const FIT = { padding: "4%", minZoom: 0.2, maxZoom: 1, duration: 0 } as const;

// Fit, Tidy and the two zoom buttons (8.3), in a row above the map so they never cover a node. No minimap.
// Tidy forgets where the writer dragged things.
export function MapToolbar() {
  const { actions } = useBoard();
  const flow = useReactFlow();
  return (
    <div className="wg-maptools" role="toolbar" aria-label={MAP_UI.tools}>
      <button type="button" className="wg-button" onClick={() => void flow.fitView(FIT)}>
        {MAP_UI.fit}
      </button>
      <button
        type="button"
        className="wg-button"
        onClick={() => {
          actions.tidy();
          // The layout is redrawn on the next frame; fit once it is there.
          requestAnimationFrame(() => requestAnimationFrame(() => void flow.fitView(FIT)));
        }}
      >
        {MAP_UI.tidy}
      </button>
      <button type="button" className="wg-button" onClick={() => void flow.zoomIn({ duration: 0 })}>
        {MAP_UI.zoomIn}
      </button>
      <button type="button" className="wg-button" onClick={() => void flow.zoomOut({ duration: 0 })}>
        {MAP_UI.zoomOut}
      </button>
    </div>
  );
}
