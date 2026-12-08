import { HELP_COPY } from "../copy";
import { Popover } from "./Popover";

// What the board does not check, said once where the writer can read it (06 6.8). It needs nothing
// from the board, so it opens before the board has loaded.
export function HelpSheet() {
  return (
    <Popover
      title={HELP_COPY.title}
      button={HELP_COPY.button}
      className="wg-button"
      panelClass="wg-popover-tall wg-help"
      align="end"
      dataId="help"
    >
      {() => (
        <ul className="wg-help-list">
          {HELP_COPY.limits.map((limit) => (
            <li key={limit.lead}>
              <strong>{limit.lead}</strong> {limit.body}
            </li>
          ))}
        </ul>
      )}
    </Popover>
  );
}
