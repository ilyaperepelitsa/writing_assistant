import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";

type Props = {
  /** What the button says. */
  button: React.ReactNode;
  /** The name of the panel for a screen reader, and its heading. */
  title: string;
  /** The button's own name when its words are not enough ("Change what it becomes: …"). */
  label?: string;
  className?: string;
  /** The button does nothing yet (the board it would change has not arrived). */
  disabled?: boolean;
  /** Added to the panel: a taller one scrolls inside the window. */
  panelClass?: string;
  /** "end" opens the panel towards the left, for a button at the right edge. */
  align?: "start" | "end";
  /** Drawn inside the panel; `close` shuts it and returns focus to the button. */
  children: (close: () => void) => React.ReactNode;
  /** Runs once, as the panel closes by any route. */
  onClose?: () => void;
  dataId?: string;
};

// A small panel that opens under its button, for settings that belong to one place (5.7). Escape and
// a press outside close it; Escape returns focus to the button. It is not a menu: it holds
// fields and a few buttons, so Tab walks through it.
export function Popover({
  button,
  title,
  label,
  className,
  panelClass,
  disabled,
  align = "start",
  children,
  onClose,
  dataId,
}: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelBox = useRef<HTMLDivElement>(null);
  const panel = useId();
  const closing = useRef(onClose);
  closing.current = onClose;

  const close = (refocus: boolean) => {
    setOpen(false);
    closing.current?.();
    if (refocus) trigger.current?.focus();
  };

  // A panel hangs from its button, so one low or far right on a narrow pane would leave the screen.
  // Slide it sideways to sit inside its pane (never by scrolling the pane, which would cut the board
  // off at the left), then bring it into view from top to bottom.
  useLayoutEffect(() => {
    const box = panelBox.current;
    if (!open || !box) return;
    box.style.translate = "";
    const edge = 16;
    const within = (box.closest(".wg-pane") ?? box.closest(".wg-root"))?.getBoundingClientRect();
    if (within) {
      const at = box.getBoundingClientRect();
      const left = Math.max(0, within.left + edge - at.left);
      const right = Math.min(0, within.right - edge - at.right);
      // The right edge wins only when the panel fits; a panel wider than its pane keeps its left edge.
      const shift = left > 0 ? left : right;
      if (shift !== 0) box.style.translate = `${shift}px 0`;
    }
    box.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
        closing.current?.();
      }
    };
    // Escape closes it wherever focus is (on its button after a click, inside it, or on the page), and
    // is spent here: it is taken in the capture phase so the board's own Escape does not also act.
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      closing.current?.();
      trigger.current?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  return (
    <div className="wg-popover-root" ref={root}>
      <button
        ref={trigger}
        type="button"
        className={className ?? "wg-gutter-button"}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        aria-label={label}
        disabled={disabled}
        data-wg-popover={dataId}
        onClick={() => {
          if (open) close(false);
          else setOpen(true);
        }}
      >
        {button}
      </button>
      {open && (
        <div
          id={panel}
          ref={panelBox}
          className={panelClass ? `wg-popover ${panelClass}` : "wg-popover"}
          data-align={align}
          role="dialog"
          aria-label={title}
        >
          <h2 className="wg-popover-title">{title}</h2>
          {children(() => close(true))}
        </div>
      )}
    </div>
  );
}
