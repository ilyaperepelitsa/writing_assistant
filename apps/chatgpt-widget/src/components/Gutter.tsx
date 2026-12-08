import { NAMES, STYLE_COPY } from "../copy";
import type { SpineEntry } from "../state/selectors";
import { RolePopover } from "./RolePopover";
import { StylePopover } from "./StylePopover";

// What the row becomes in the draft, and how long: two buttons that open the role and the
// length-and-style panels (5.6). A node with one possible role has nothing to choose, so its
// first line is plain words.
export function Gutter({ entry }: { entry: SpineEntry }) {
  return (
    <div className="wg-gutter">
      <div className="wg-gutter-becomes">
        <RolePopover id={entry.id} becomes={entry.becomes}>
          {entry.stale && (
            <span
              className="wg-dot"
              role="img"
              aria-label={NAMES.changedSinceDraft}
              title={NAMES.changedSinceDraft}
            />
          )}
        </RolePopover>
      </div>
      <div className="wg-gutter-length">
        <StylePopover id={entry.id} summary={entry.length ?? STYLE_COPY.short} />
      </div>
    </div>
  );
}
