import { CONNECT_COPY } from "../copy";
import { connectTargets, trayItems } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { RowMenu } from "./RowMenu";

// What the server keeps but does not write: a point or a piece of support with nothing to hang
// from. Each can be connected to a place that would take it; the tray is not drawn when empty (5.7).
export function UnconnectedTray() {
  const { view, actions, rows } = useBoard();
  const items = trayItems(view);
  if (items.length === 0) return null;

  return (
    <section className="wg-tray" aria-labelledby="wg-tray-heading" data-wg-tray>
      <h2 className="wg-tray-heading" id="wg-tray-heading">
        {CONNECT_COPY.heading}
      </h2>
      <ul className="wg-tray-list">
        {items.map((item) => (
          <li className="wg-tray-item" key={item.id} data-wg-unconnected={item.id} data-kind={item.kind}>
            <div className="wg-tray-words">
              <p className="wg-tray-kind">
                {CONNECT_COPY.kind[item.kind]}
                {item.label ? `: ${item.label}` : ""}
              </p>
              <p className="wg-tray-text">{item.text}</p>
              <p className="wg-tray-note">
                {CONNECT_COPY.note}
                {item.under > 0 ? ` ${CONNECT_COPY.carries(item.under)}` : ""}
              </p>
            </div>
            <RowMenu
              id={item.id}
              trigger={CONNECT_COPY.connect}
              label={`${CONNECT_COPY.connect} ${item.text}`}
              items={connectTargets(rows, item.kind).map((target) => ({
                label: target.label,
                onSelect: () => void actions.move({ op: "move", id: item.id, to: target.id }),
              }))}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
