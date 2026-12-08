import { MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NAMES } from "../copy";
import type { Actions } from "../state/actions";
import { moveChange } from "../state/selectors";
import { useBoard } from "./BoardContext";

export type MenuItem = { label: string; onSelect: () => void };

/** "Move up" and "Move down", for those moves that exist from where the node is now. */
export function moveItems(siblings: string[], id: string, actions: Actions): MenuItem[] {
  const items: MenuItem[] = [];
  const up = moveChange(siblings, id, "up");
  const down = moveChange(siblings, id, "down");
  if (up) items.push({ label: NAMES.moveUp, onSelect: () => void actions.move(up) });
  if (down) items.push({ label: NAMES.moveDown, onSelect: () => void actions.move(down) });
  return items;
}

type Props = { id: string; label: string; items: MenuItem[] };

// The row menu: the keyboard's way to do everything dragging does (5.8). Items that are not
// allowed from here are not drawn.
export function RowMenu({ id, label, items }: Props) {
  const { remember } = useBoard();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (items.length === 0) return null;

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) button.current?.focus();
  };

  const step = (from: HTMLElement, direction: 1 | -1) => {
    const all = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const at = all.indexOf(from);
    all[(at + direction + all.length) % all.length]?.focus();
  };

  return (
    <div className="wg-menu-root" ref={root}>
      <button
        ref={button}
        type="button"
        className="wg-icon-button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-wg-menu={id}
        onClick={() => setOpen((was) => !was)}
      >
        <MoreHorizontal size={16} aria-hidden="true" />
      </button>
      {open && (
        <ul
          className="wg-menu"
          role="menu"
          aria-label={label}
          onKeyDown={(event) => {
            const target = event.target as HTMLElement;
            if (event.key === "Escape") {
              event.preventDefault();
              close(true);
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              step(target, 1);
            } else if (event.key === "ArrowUp") {
              event.preventDefault();
              step(target, -1);
            } else if (event.key === "Tab") {
              close(false);
            }
          }}
        >
          {items.map((item) => (
            <li role="none" key={item.label}>
              <button
                type="button"
                role="menuitem"
                className="wg-menu-item"
                onClick={() => {
                  remember(id);
                  close(false);
                  item.onSelect();
                }}
              >
                {item.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
