// A detail the draft needs and the writer has not given, shown where it will go. Clicking goes to
// its field on the board. Like a sentence it is a span with a button role: a target inside a line
// of text is exempt from the 44 px minimum (WCAG 2.5.8), and a real button would break the line.
export function PlaceholderPill({ gapId, label, onGo }: { gapId: string; label: string; onGo: (gapId: string) => void }) {
  return (
    <span
      role="button"
      tabIndex={0}
      className="wg-pill"
      data-wg-pill={gapId}
      aria-label={`Missing: ${label}. Go to it on the board.`}
      onClick={(event) => {
        event.stopPropagation();
        onGo(gapId);
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        event.stopPropagation();
        onGo(gapId);
      }}
    >
      {label}
    </span>
  );
}
