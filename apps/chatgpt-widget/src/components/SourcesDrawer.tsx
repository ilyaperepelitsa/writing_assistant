import type { BoardView } from "@writing-assistant/contracts";
import { useEffect, useRef, useState } from "react";
import { NAMES, QUOTE_COPY, TRACE_COPY } from "../copy";
import { quoteSelectedIn } from "../lib/sourceSelection";
import { sourceUseText } from "../lib/sourceUse";
import { sourceSegments, type SentenceTrace } from "../state/selectors";
import { useBoard } from "./BoardContext";
import { TracePanel } from "./TracePanel";

type Props = {
  view: BoardView;
  traced: SentenceTrace | null;
  onClose: () => void;
  onGo: (gapId: string) => void;
};

// The bottom of the board pane (a sheet on a narrow one): the trace of the selected sentence, then
// each source in full with the quoted words marked. Read only: the words are never edited here.
export function SourcesDrawer({ view, traced, onClose, onGo }: Props) {
  const { actions, ui } = useBoard();
  const sources = view.graph.sources;
  const [tab, setTab] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const traceSource = traced?.evidence.find((e) => e.quote)?.quote?.sourceId ?? null;
  const shown = sources.find((s) => s.id === (tab ?? traceSource))?.id ?? sources[0]?.id ?? null;
  const active = traced?.evidence.map((e) => e.id) ?? [];

  // A new trace brings its own source forward, and the quoted words into view.
  useEffect(() => setTab(null), [traced?.sentenceId]);
  // Only the source's own box scrolls to the words: scrolling the drawer would push the trace out of view.
  useEffect(() => {
    const box = panel.current;
    const mark = box?.querySelector<HTMLElement>("[data-active]");
    if (box && mark) box.scrollTop = Math.max(0, mark.offsetTop - box.clientHeight / 3);
  }, [traced?.sentenceId, shown]);

  // What the writer selects in the source is kept as a passage, ready to back a point. A selection
  // anywhere else leaves it be: pressing a button elsewhere must not lose it.
  const kept = useRef(ui.passage);
  kept.current = ui.passage;
  useEffect(() => {
    const box = panel.current;
    const source = sources.find((s) => s.id === shown);
    if (!box || !source) return;
    const read = () => {
      const quote = quoteSelectedIn(box, source.text);
      if (!quote) return;
      const now = kept.current;
      if (now && now.sourceId === source.id && now.quote.locator === quote.locator) return;
      actions.selectPassage({ sourceId: source.id, quote });
    };
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, [shown, sources, actions]);
  // A passage belongs to the source it was selected in.
  useEffect(() => {
    if (kept.current && kept.current.sourceId !== shown) actions.selectPassage(null);
  }, [shown, actions]);

  const waitingFor = ui.quoting
    ? (view.graph.nodes.find((n) => n.id === ui.quoting)?.text ?? null)
    : null;
  const words = ui.passage ? ui.passage.quote.exact.split(/\s+/).filter(Boolean).length : 0;

  const move = (event: React.KeyboardEvent) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    const at = sources.findIndex((s) => s.id === shown);
    const next = sources[(at + (event.key === "ArrowRight" ? 1 : sources.length - 1)) % sources.length];
    if (!next) return;
    event.preventDefault();
    setTab(next.id);
    requestAnimationFrame(() =>
      document.querySelector<HTMLElement>(`[data-wg-source-tab="${CSS.escape(next.id)}"]`)?.focus(),
    );
  };

  return (
    <aside className="wg-drawer" data-wg-drawer aria-label={NAMES.sources}>
      {traced ? (
        <TracePanel trace={traced} onClose={onClose} onGo={onGo} />
      ) : (
        <div className="wg-drawer-head">
          <p className="wg-trace-hint">{TRACE_COPY.hint}</p>
          <button type="button" className="wg-button" onClick={onClose}>
            {NAMES.closeTrace}
          </button>
        </div>
      )}
      {shown === null ? (
        <p className="wg-empty">{TRACE_COPY.noSources}</p>
      ) : (
        <div className="wg-sources">
          <div className="wg-tabs" role="tablist" aria-label={NAMES.sources} onKeyDown={move}>
            {sources.map((source) => (
              <button
                key={source.id}
                type="button"
                role="tab"
                className="wg-button wg-tab"
                data-wg-source-tab={source.id}
                aria-selected={source.id === shown}
                tabIndex={source.id === shown ? 0 : -1}
                onClick={() => setTab(source.id)}
              >
                {source.label}
              </button>
            ))}
          </div>
          <p className="wg-source-use" data-wg-source-use={shown}>
            {sourceUseText(view.source_use[shown])}
          </p>
          <div className="wg-quotebar" data-wg-quotebar role="status">
            <p className="wg-quote-line">
              {waitingFor !== null
                ? ui.passage
                  ? QUOTE_COPY.ready(words, waitingFor)
                  : QUOTE_COPY.waiting(waitingFor)
                : ui.passage
                  ? `${QUOTE_COPY.chosen(words)} ${QUOTE_COPY.next}`
                  : QUOTE_COPY.hint}
            </p>
            {ui.quoting !== null && (
              <span className="wg-quote-actions">
                <button
                  type="button"
                  className="wg-button wg-button-primary"
                  data-wg-use-passage
                  disabled={ui.passage === null || ui.busy !== null}
                  onClick={() => ui.passage && ui.quoting && void actions.addQuote(ui.quoting, ui.passage)}
                >
                  {QUOTE_COPY.use}
                </button>
                <button type="button" className="wg-button" onClick={() => actions.quoteFor(null)}>
                  {QUOTE_COPY.cancel}
                </button>
              </span>
            )}
          </div>
          <div className="wg-source" role="tabpanel" ref={panel} data-wg-source={shown} tabIndex={0}>
            {sourceSegments(view, shown, active).map((segment, i) =>
              segment.evidenceId === null ? (
                <span key={i} data-wg-base={segment.start}>
                  {segment.text}
                </span>
              ) : (
                <mark
                  key={i}
                  className="wg-quoted"
                  data-wg-base={segment.start}
                  data-wg-quoted={segment.evidenceId}
                  data-active={segment.active || undefined}
                >
                  {segment.text}
                </mark>
              ),
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
