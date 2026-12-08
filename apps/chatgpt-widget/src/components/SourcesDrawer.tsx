import type { BoardView } from "@writing-assistant/contracts";
import { useEffect, useRef, useState } from "react";
import { NAMES, TRACE_COPY } from "../copy";
import { sourceSegments, type SentenceTrace } from "../state/selectors";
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
          <div className="wg-source" role="tabpanel" ref={panel} data-wg-source={shown} tabIndex={0}>
            {sourceSegments(view, shown, active).map((segment, i) =>
              segment.evidenceId === null ? (
                segment.text
              ) : (
                <mark
                  key={i}
                  className="wg-quoted"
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
