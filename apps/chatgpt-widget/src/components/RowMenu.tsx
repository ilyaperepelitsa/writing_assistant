import { MoreHorizontal } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { NAMES, REQUIREMENT_COPY } from "../copy";
import type { Actions } from "../state/actions";
import { moveChange, moveUnderTargets, type Spine } from "../state/selectors";
import { useBoard } from "./BoardContext";

/** An item either does something, or opens a second list under its own name. */
export type MenuItem = { label: string; onSelect?: () => void; submenu?: MenuItem[] };

/** "Move up" and "Move down", for those moves that exist from where the node is now. */
export function moveItems(siblings: string[], id: string, actions: Actions): MenuItem[] {
  const items: MenuItem[] = [];
  const up = moveChange(siblings, id, "up");
  const down = moveChange(siblings, id, "down");
  if (up) items.push({ label: NAMES.moveUp, onSelect: () => void actions.move(up) });
  if (down) items.push({ label: NAMES.moveDown, onSelect: () => void actions.move(down) });
  return items;
}

/** "Move under…", with every other point to move a piece of support under; none where it has none. */
export function moveUnderItems(rows: Spine, id: string, actions: Actions): MenuItem[] {
  const targets = moveUnderTargets(rows, id);
  if (targets.length === 0) return [];
  return [
    {
      label: REQUIREMENT_COPY.moveUnder,
      submenu: targets.map((target) => ({
        label: target.label,
        onSelect: () => void actions.move({ op: "move", id, to: target.id }),
      })),
    },
  ];
}

type Props = {
  id: string;
  label: string;
  items: MenuItem[];
  /** Words on the button instead of the three dots: "Connect to…". */
  trigger?: string;
};

// The row menu: the keyboard's way to do everything dragging does (5.8). Items that are not
// allowed from here are not drawn.
export function RowMenu({ id, label, items, trigger }: Props) {
  const { remember } = useBoard();
  const [open, setOpen] = useState(false);
  // The item whose list is showing in place of the menu, if any.
  const [inside, setInside] = useState<MenuItem | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // Focus lands on the first item of the list that is showing; coming back from a second list it
  // lands on the item that opened it.
  const opener = useRef<string | null>(null);
  useEffect(() => {
    if (!open) return;
    const all = [...(root.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];
    const from = opener.current;
    opener.current = null;
    (all.find((el) => from !== null && el.textContent === from) ?? all[0])?.focus();
  }, [open, inside]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [open]);

  if (items.length === 0) return null;

  const close = (refocus: boolean) => {
    setOpen(false);
    setInside(null);
    if (refocus) button.current?.focus();
  };

  // Out of a second list and back to the menu, with the item that opened it focused.
  const back = () => {
    opener.current = inside?.label ?? null;
    setInside(null);
  };

  const shown = inside?.submenu ?? items;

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
        className={trigger ? "wg-button wg-menu-words" : "wg-icon-button"}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-wg-menu={id}
        onClick={() => setOpen((was) => !was)}
      >
        {trigger ?? <MoreHorizontal size={16} aria-hidden="true" />}
      </button>
      {open && (
        <ul
          className="wg-menu"
          data-from={trigger ? "words" : undefined}
          role="menu"
          aria-label={inside ? inside.label : label}
          onKeyDown={(event) => {
            const target = event.target as HTMLElement;
            if (event.key === "Escape") {
              event.preventDefault();
              if (inside) back();
              else close(true);
            } else if (event.key === "ArrowLeft" && inside) {
              event.preventDefault();
              back();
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
          {shown.map((item) => (
            <li role="none" key={item.label}>
              <button
                type="button"
                role="menuitem"
                className="wg-menu-item"
                aria-haspopup={item.submenu ? "menu" : undefined}
                onClick={() => {
                  if (item.submenu) {
                    setInside(item);
                    return;
                  }
                  remember(id);
                  close(false);
                  item.onSelect?.();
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
