import { useRef } from "react";
import { ROLE_COPY } from "../copy";
import { errorText } from "../lib/codes";
import { roleOptions } from "../state/styling";
import { useBoard } from "./BoardContext";
import { Popover } from "./Popover";

type Props = { id: string; /** What the node becomes now: the button's words. */ becomes: string; children?: React.ReactNode };

// What a node becomes in the draft, as a short list of the roles it may take, each with a line on
// what that means (5.6). Arrow keys move between the choices; Enter or Space picks one.
export function RolePopover({ id, becomes, children }: Props) {
  const { view, actions, ui, remember } = useBoard();
  const options = roleOptions(view, id);
  const list = useRef<HTMLDivElement>(null);
  const failed = ui.error?.at === id && ui.error.code === "role_not_allowed" ? ui.error : null;

  // One role to take (the main point, the ask): there is nothing to choose, so nothing to open.
  if (options.length < 2) return <span className="wg-gutter-text">{children}{becomes}</span>;

  return (
    <Popover
      title={ROLE_COPY.heading}
      label={`${ROLE_COPY.heading}: ${becomes}`}
      dataId={`role:${id}`}
      button={
        <>
          {children}
          {becomes}
        </>
      }
    >
      {(close) => (
        <div
          ref={list}
          role="radiogroup"
          aria-label={ROLE_COPY.heading}
          className="wg-roles"
          onKeyDown={(event) => {
            if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
            event.preventDefault();
            const all = [...(list.current?.querySelectorAll<HTMLElement>('[role="radio"]') ?? [])];
            const at = all.indexOf(event.target as HTMLElement);
            all[(at + (event.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
          }}
        >
          {options.map((option) => (
            <button
              key={option.role}
              type="button"
              role="radio"
              className="wg-role"
              aria-checked={option.checked}
              tabIndex={option.checked ? 0 : -1}
              data-wg-role={option.role}
              ref={(el) => {
                // Focus starts on the role it has now.
                if (el && option.checked && !el.dataset.seen) {
                  el.dataset.seen = "1";
                  el.focus();
                }
              }}
              onClick={() => {
                if (option.checked) {
                  close();
                  return;
                }
                remember(id);
                void actions.setRole(id, option.role);
                close();
              }}
            >
              <span className="wg-role-mark" aria-hidden="true" />
              <span className="wg-role-words">
                <span className="wg-role-label">{option.label}</span>
                <span className="wg-role-note">{option.note}</span>
              </span>
            </button>
          ))}
          {failed && (
            <p className="wg-popover-error" role="alert">
              {errorText(failed.code)}
            </p>
          )}
        </div>
      )}
    </Popover>
  );
}
