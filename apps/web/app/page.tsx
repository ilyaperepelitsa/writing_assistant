"use client";

import type {
  Annotation,
  ClarifyingDetail,
  ContentPlan,
  ParagraphPlan,
  RewriteSuggestion,
  TextSelector,
  WritingContext,
  WritingSession
} from "@writing-assistant/contracts";
import {
  FileText,
  Highlighter,
  Info,
  Monitor,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sun,
  Trash2,
  Type,
  Wand2,
  X
} from "lucide-react";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useState } from "react";

const DEFAULT_API_BASE = process.env.NEXT_PUBLIC_ASSISTANT_API_BASE ?? "http://127.0.0.1:8810";

function apiBase(): string {
  if (typeof window === "undefined") {
    return DEFAULT_API_BASE;
  }
  const configured = new URLSearchParams(window.location.search).get("api");
  if (configured && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(configured)) {
    return configured;
  }
  return DEFAULT_API_BASE;
}

const defaultContext: WritingContext = {
  intent: "Explain the idea clearly while preserving local control over revisions.",
  audience: "A busy executive reader",
  markdown_style: "proposal",
  target_paragraph_count: 3,
  important_points: ["localized rewrites", "structured intent", "no whole-draft churn"],
  constraints: ["Preserve untouched text during local rewrites"],
  highlight_important: true,
  allow_bullets: false
};

const defaultPlan: ContentPlan = {
  paragraphs: [
    {
      index: 0,
      theme: "Frame the writing problem",
      emphasis: "high",
      desired_role: "intro",
      sentence_count_min: 2,
      sentence_count_max: 4,
      words_per_sentence_min: 10,
      words_per_sentence_max: 22,
      important_points: ["Chat-style iteration rewrites too much at once"],
      details: [
        {
          detail_type: "argument",
          text: "Normal chat iteration tends to rewrite the entire response.",
          detail_level: "normal",
          importance: "high"
        }
      ]
    },
    {
      index: 1,
      theme: "Explain structured local control",
      emphasis: "critical",
      desired_role: "body",
      sentence_count_min: 3,
      sentence_count_max: 5,
      words_per_sentence_min: 12,
      words_per_sentence_max: 24,
      important_points: ["Every span keeps an intent and rewrite policy"],
      details: [
        {
          detail_type: "constraint",
          text: "Every span should know its communicative role and rewrite policy.",
          detail_level: "deep",
          importance: "must_include"
        }
      ]
    },
    {
      index: 2,
      theme: "Close with practical next step",
      emphasis: "medium",
      desired_role: "conclusion",
      sentence_count_min: 2,
      sentence_count_max: 3,
      words_per_sentence_min: 9,
      words_per_sentence_max: 18,
      important_points: ["Apply only the local patch the user accepts"],
      details: [
        {
          detail_type: "example",
          text: "The user can click a claim, ask for a softer phrasing, and apply only that patch.",
          detail_level: "normal",
          importance: "high"
        }
      ]
    }
  ]
};

type ProviderInfo = {
  provider: "mock" | "openai";
  models: string[];
  available: boolean;
  disclosure: string;
};

type ThemeMode = "system" | "light" | "dark";

const POINT_COLORS = ["#d73027", "#fc8d59", "#fee090", "#e0f3f8", "#91bfdb", "#4575b4"];

const STYLE_EXAMPLES: Record<WritingContext["markdown_style"], string> = {
  plain: "Plain: one clean paragraph, no extra markdown.",
  article: "Article: headline-like claim, evidence, then implication.",
  outline: "Outline: short sections or bullets for scanability.",
  proposal: "Proposal: problem, decision, constraints, next step.",
  email: "Email: direct opener, crisp context, concrete ask.",
  custom: "Custom: follow the paragraph instructions exactly."
};

function splitLines(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function paragraphDefaults(index: number): ParagraphPlan {
  const detail: ClarifyingDetail = {
    detail_type: "argument",
    text: "Add the evidence or reasoning this paragraph must carry.",
    detail_level: "normal",
    importance: "medium"
  };
  return {
    index,
    theme: `Paragraph ${index + 1} theme`,
    emphasis: "medium",
    desired_role: index === 0 ? "intro" : "body",
    details: [detail],
    important_points: [""],
    sentence_count_min: 2,
    sentence_count_max: 4,
    words_per_sentence_min: 10,
    words_per_sentence_max: 22
  };
}

function normalizePlan(plan: ContentPlan): ContentPlan {
  return {
    paragraphs: plan.paragraphs.map((paragraph, index) => ({
      ...paragraph,
      index,
      important_points: paragraph.important_points ?? [],
      sentence_count_min: paragraph.sentence_count_min ?? 2,
      sentence_count_max: paragraph.sentence_count_max ?? 4,
      words_per_sentence_min: paragraph.words_per_sentence_min ?? 10,
      words_per_sentence_max: paragraph.words_per_sentence_max ?? 22
    }))
  };
}

function planImportantPoints(plan: ContentPlan): string[] {
  return plan.paragraphs.flatMap((paragraph) =>
    (paragraph.important_points ?? []).map((point) => point.trim()).filter(Boolean)
  );
}

function cssVarStyle(vars: Record<string, string>): CSSProperties {
  return vars as CSSProperties;
}

function renderAnnotatedText(
  text: string,
  annotations: Annotation[],
  selectedId: string | null,
  onSelect: (annotation: Annotation) => void
) {
  const ordered = annotations
    .filter((annotation) => annotation.selector.exact.length > 1)
    .sort((a, b) => a.selector.char_start - b.selector.char_start);
  const chunks: React.ReactNode[] = [];
  let cursor = 0;
  for (const annotation of ordered) {
    const { char_start, char_end } = annotation.selector;
    if (char_start < cursor || char_end > text.length || char_end <= char_start) {
      continue;
    }
    chunks.push(text.slice(cursor, char_start));
    chunks.push(
      <button
        className="annotated"
        data-importance={annotation.importance}
        data-testid="annotated-span"
        key={annotation.id}
        title={annotation.message}
        aria-pressed={annotation.id === selectedId}
        onClick={() => onSelect(annotation)}
      >
        {text.slice(char_start, char_end)}
      </button>
    );
    cursor = char_end;
  }
  chunks.push(text.slice(cursor));
  return chunks;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${apiBase()}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {})
    }
  });
  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || response.statusText);
  }
  return response.json() as Promise<T>;
}

export default function Home() {
  const [title, setTitle] = useState("CEO response draft");
  const [context, setContext] = useState(defaultContext);
  const [plan, setPlan] = useState<ContentPlan>(defaultPlan);
  const [draft, setDraft] = useState("");
  const [session, setSession] = useState<WritingSession | null>(null);
  const [selected, setSelected] = useState<Annotation | null>(null);
  const [instruction, setInstruction] = useState("make this clearer without changing the claim");
  const [suggestion, setSuggestion] = useState<RewriteSuggestion | null>(null);
  const [provider, setProvider] = useState<"mock" | "openai">("mock");
  const [providers, setProviders] = useState<ProviderInfo[]>([
    {
      provider: "mock",
      models: ["mock-deterministic-v1"],
      available: true,
      disclosure: "Local deterministic mock; no document text leaves this machine."
    }
  ]);
  const [themeMode, setThemeMode] = useState<ThemeMode>("system");
  const [fontSize, setFontSize] = useState(18);
  const [demoStarted, setDemoStarted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasUnsavedDraft = Boolean(session && draft !== session.source_markdown);
  const visibleAnnotations = hasUnsavedDraft ? [] : session?.annotations ?? [];

  useEffect(() => {
    api<{ providers: ProviderInfo[] }>("/providers/models")
      .then((payload) => setProviders(payload.providers))
      .catch(() => {
        setProviders((current) => current);
      });
  }, []);

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get("theme");
    if (requested === "light" || requested === "dark" || requested === "system") {
      setThemeMode(requested);
      return;
    }
    const stored = window.localStorage.getItem("writing-assistant-theme");
    if (stored === "light" || stored === "dark" || stored === "system") {
      setThemeMode(stored);
    }
  }, []);

  useEffect(() => {
    const stored = window.localStorage.getItem("writing-assistant-font-size");
    const parsed = stored ? Number(stored) : NaN;
    if (Number.isFinite(parsed)) {
      setFontSize(Math.min(24, Math.max(14, parsed)));
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("writing-assistant-font-size", String(fontSize));
  }, [fontSize]);

  useEffect(() => {
    const applyTheme = () => {
      const effective =
        themeMode === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : themeMode;
      document.documentElement.dataset.theme = effective;
      document.documentElement.dataset.themeMode = themeMode;
      window.localStorage.setItem("writing-assistant-theme", themeMode);
    };
    applyTheme();
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    media.addEventListener("change", applyTheme);
    return () => media.removeEventListener("change", applyTheme);
  }, [themeMode]);

  const status = useMemo(() => {
    if (!session) return ["mock-ready", "no session"];
    const items = [
      `revision ${session.revision_id.slice(0, 10)}`,
      `${session.annotations.length} annotations`,
      `${session.rewrite_suggestions.length} rewrites`
    ];
    if (draft !== session.source_markdown) {
      items.push("unsaved draft");
    }
    return items;
  }, [draft, session]);

  function updateParagraph(index: number, patch: Partial<ParagraphPlan>) {
    setPlan((current) => ({
      paragraphs: current.paragraphs.map((paragraph, position) =>
        position === index ? { ...paragraph, ...patch } : paragraph
      )
    }));
  }

  function addParagraph() {
    setPlan((current) => normalizePlan({ paragraphs: [...current.paragraphs, paragraphDefaults(current.paragraphs.length)] }));
    setContext((current) => ({
      ...current,
      target_paragraph_count: Math.min(20, current.target_paragraph_count + 1)
    }));
  }

  function resizeParagraphs(value: number) {
    const target = Math.min(20, Math.max(1, Number.isFinite(value) ? value : 1));
    setPlan((current) => {
      const paragraphs = current.paragraphs.slice(0, target);
      while (paragraphs.length < target) {
        paragraphs.push(paragraphDefaults(paragraphs.length));
      }
      return normalizePlan({ paragraphs });
    });
    setContext((current) => ({ ...current, target_paragraph_count: target }));
  }

  function removeParagraph(index: number) {
    setPlan((current) => {
      const remaining = current.paragraphs.filter((_, position) => position !== index);
      return normalizePlan({ paragraphs: remaining.length ? remaining : [paragraphDefaults(0)] });
    });
    setContext((current) => ({
      ...current,
      target_paragraph_count: Math.max(1, current.target_paragraph_count - 1)
    }));
  }

  function updateParagraphPoint(paragraphIndex: number, pointIndex: number, value: string) {
    setPlan((current) =>
      normalizePlan({
        paragraphs: current.paragraphs.map((paragraph, position) => {
          if (position !== paragraphIndex) return paragraph;
          const points = [...(paragraph.important_points ?? [])];
          points[pointIndex] = value;
          return { ...paragraph, important_points: points };
        })
      })
    );
  }

  function addParagraphPoint(paragraphIndex: number) {
    setPlan((current) =>
      normalizePlan({
        paragraphs: current.paragraphs.map((paragraph, position) =>
          position === paragraphIndex
            ? { ...paragraph, important_points: [...(paragraph.important_points ?? []), ""] }
            : paragraph
        )
      })
    );
  }

  function removeParagraphPoint(paragraphIndex: number, pointIndex: number) {
    setPlan((current) =>
      normalizePlan({
        paragraphs: current.paragraphs.map((paragraph, position) =>
          position === paragraphIndex
            ? {
                ...paragraph,
                important_points: (paragraph.important_points ?? []).filter((_, index) => index !== pointIndex)
              }
            : paragraph
        )
      })
    );
  }

  function contextForRequest(): WritingContext {
    return { ...context, important_points: planImportantPoints(plan), target_paragraph_count: plan.paragraphs.length };
  }

  async function createSession() {
    setBusy(true);
    setError(null);
    setSuggestion(null);
    try {
      const created = await api<WritingSession>("/sessions", {
        method: "POST",
        body: JSON.stringify({
          title,
          source_markdown: draft,
          context: contextForRequest(),
          content_plan: normalizePlan(plan)
        })
      });
      setSession(created);
      setDraft(created.source_markdown);
      setSelected(created.annotations[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("demo") !== "1" || demoStarted || session || busy) {
      return;
    }
    setDemoStarted(true);
    void createSession();
  }, [busy, demoStarted, session]);

  async function analyze() {
    if (!session) return createSession();
    setBusy(true);
    setError(null);
    try {
      const saved = await api<WritingSession>(`/sessions/${session.id}`, {
        method: "PUT",
        body: JSON.stringify({
          ...session,
          source_markdown: draft,
          context: contextForRequest(),
          content_plan: normalizePlan(plan)
        })
      });
      const analyzed = await api<WritingSession>(`/sessions/${saved.id}/analyze`, {
        method: "POST",
        body: JSON.stringify({ provider })
      });
      setSession(analyzed);
      setDraft(analyzed.source_markdown);
      setSelected(analyzed.annotations[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function rewrite() {
    if (!session || !selected) return;
    if (hasUnsavedDraft) {
      setError("Analyze the current draft before rewriting a saved annotation.");
      setSuggestion(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = await api<{ suggestion: RewriteSuggestion; session?: WritingSession }>(`/sessions/${session.id}/rewrite`, {
        method: "POST",
        body: JSON.stringify({
          session_id: session.id,
          expected_revision_id: session.revision_id,
          selector: selected.selector,
          instruction,
          provider
        })
      });
      setSuggestion(payload.suggestion);
      if (payload.session) {
        setSession(payload.session);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function applyRewrite() {
    if (!session || !suggestion) return;
    if (hasUnsavedDraft) {
      setError("Analyze the current draft before applying a saved rewrite.");
      setSuggestion(null);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const updated = await api<WritingSession>(`/sessions/${session.id}/apply-rewrite`, {
        method: "POST",
        body: JSON.stringify({
          expected_revision_id: session.revision_id,
          suggestion_id: suggestion.id
        })
      });
      setSession(updated);
      setDraft(updated.source_markdown);
      setSelected(updated.annotations[0] ?? null);
      setSuggestion(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function rejectRewrite() {
    if (!session || !suggestion) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await api<WritingSession>(`/sessions/${session.id}/reject-rewrite`, {
        method: "POST",
        body: JSON.stringify({ suggestion_id: suggestion.id })
      });
      setSession(updated);
      setSuggestion(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  function updateConstraints(value: string) {
    setContext((current) => ({ ...current, constraints: splitLines(value) }));
  }

  function selectAnnotation(annotation: Annotation) {
    if (hasUnsavedDraft) return;
    setSelected(annotation);
    setSuggestion(null);
  }

  function updateDraft(value: string) {
    setDraft(value);
    if (session && value !== session.source_markdown) {
      setSelected(null);
      setSuggestion(null);
    }
  }

  const selectedSelector: TextSelector | null = selected?.selector ?? null;
  const readerStyle = cssVarStyle({ "--reader-font-size": `${fontSize}px` });

  return (
    <main className="app-shell" style={readerStyle}>
      <aside className="rail">
        <div className="brand">
          <div className="brand-mark">
            <FileText size={21} />
          </div>
          <div>
            <p className="eyebrow">Structured draft lab</p>
            <h1>Writing Assistant</h1>
          </div>
        </div>

        <div className="form-grid">
          <label>
            Session title
            <input value={title} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <label>
            Intent
            <textarea
              value={context.intent}
              onChange={(event) => setContext({ ...context, intent: event.target.value })}
            />
          </label>
          <label>
            Audience
            <input
              value={context.audience ?? ""}
              onChange={(event) => setContext({ ...context, audience: event.target.value })}
            />
          </label>
          <div className="row">
            <label>
              Paragraphs
              <input
                min={1}
                max={20}
                type="number"
                value={plan.paragraphs.length}
                onChange={(event) => resizeParagraphs(Number(event.target.value))}
              />
            </label>
            <label>
              <span className="label-with-tool">
                Style
                <span className="tooltip-wrap">
                  <button
                    className="icon-button ghost"
                    data-testid="style-help-button"
                    type="button"
                    aria-label="Show style examples"
                  >
                    <Info size={14} />
                  </button>
                  <span className="tooltip-panel" data-testid="style-tooltip" role="tooltip">
                    {Object.entries(STYLE_EXAMPLES).map(([name, example]) => (
                      <span key={name}>{example}</span>
                    ))}
                  </span>
                </span>
              </span>
              <select
                value={context.markdown_style}
                onChange={(event) =>
                  setContext({
                    ...context,
                    markdown_style: event.target.value as WritingContext["markdown_style"]
                  })
                }
              >
                <option value="plain">Plain</option>
                <option value="article">Article</option>
                <option value="outline">Outline</option>
                <option value="proposal">Proposal</option>
                <option value="email">Email</option>
                <option value="custom">Custom</option>
              </select>
            </label>
          </div>
          <label className="check-row">
            <input
              type="checkbox"
              checked={context.highlight_important}
              onChange={(event) => setContext({ ...context, highlight_important: event.target.checked })}
            />
            Highlight important points
          </label>
          <label className="check-row">
            <input
              type="checkbox"
              checked={context.allow_bullets}
              onChange={(event) => setContext({ ...context, allow_bullets: event.target.checked })}
            />
            Allow bullets
          </label>
          <label>
            Constraints
            <textarea value={context.constraints.join("\n")} onChange={(event) => updateConstraints(event.target.value)} />
          </label>
          <label>
            Provider
            <select
              value={provider}
              onChange={(event) => setProvider(event.target.value as "mock" | "openai")}
            >
              {providers.map((item) => (
                <option disabled={!item.available} key={item.provider} value={item.provider}>
                  {item.provider}{item.available ? "" : " (not configured)"}
                </option>
              ))}
            </select>
          </label>
          <p className="provider-note">
            {providers.find((item) => item.provider === provider)?.disclosure}
          </p>
          <div className="button-row">
            <button className="command" disabled={busy} onClick={createSession}>
              <Save size={16} /> Create
            </button>
            <button className="command secondary" data-testid="analyze-button" disabled={busy} onClick={analyze}>
              <Play size={16} /> Analyze
            </button>
          </div>
          {error ? <div className="error">{error}</div> : null}
        </div>
      </aside>

      <section className="workspace">
        <header className="workspace-header">
          <div>
            <p className="eyebrow">Draft surface</p>
            <h2>{session?.title ?? title}</h2>
          </div>
          <div className="status-strip">
            <label className="font-control" title="Draft font size">
              <Type size={15} />
              <input
                aria-label="Draft font size"
                data-testid="font-size-slider"
                max={24}
                min={14}
                type="range"
                value={fontSize}
                onChange={(event) => setFontSize(Number(event.target.value))}
              />
              <span>{fontSize}px</span>
            </label>
            <div className="theme-toggle" aria-label="Theme">
              <button
                aria-pressed={themeMode === "system"}
                onClick={() => setThemeMode("system")}
                title="System theme"
              >
                <Monitor size={15} />
              </button>
              <button
                aria-pressed={themeMode === "light"}
                onClick={() => setThemeMode("light")}
                title="Light theme"
              >
                <Sun size={15} />
              </button>
              <button
                aria-pressed={themeMode === "dark"}
                onClick={() => setThemeMode("dark")}
                title="Dark theme"
              >
                <Moon size={15} />
              </button>
            </div>
            {status.map((item) => (
              <span className="chip" key={item}>
                {item}
              </span>
            ))}
          </div>
        </header>
        <div className="editor-grid">
          <div className="draft-pane">
            <label>
              Markdown draft
              <textarea
                className="draft-editor"
                data-testid="draft-editor"
                value={draft}
                onChange={(event) => updateDraft(event.target.value)}
                placeholder="Paste a draft here, or leave blank and create a session from the paragraph plan."
              />
            </label>
          </div>
          <div className="render-pane">
            <h2>Annotated reading view</h2>
            <div className="rendered-doc" data-testid="rendered-doc">
              {renderAnnotatedText(draft, visibleAnnotations, selected?.id ?? null, selectAnnotation)}
            </div>
          </div>
        </div>
      </section>

      <aside className="inspector">
        <div className="section-head">
          <p className="eyebrow">Paragraph plan</p>
          <button
            className="icon-button"
            data-testid="add-paragraph-button"
            type="button"
            title="Add paragraph"
            onClick={addParagraph}
          >
            <Plus size={16} />
          </button>
        </div>
        <div className="form-grid">
          {plan.paragraphs.map((paragraph, index) => (
            <div className="annotation-card" key={index}>
              <div className="card-title-row">
                <h3>Paragraph {index + 1}</h3>
                <button
                  className="icon-button ghost"
                  disabled={plan.paragraphs.length === 1}
                  type="button"
                  title="Remove paragraph"
                  onClick={() => removeParagraph(index)}
                >
                  <Trash2 size={14} />
                </button>
              </div>
              <label>
                Theme
                <input
                  value={paragraph.theme}
                  onChange={(event) => updateParagraph(index, { theme: event.target.value })}
                />
              </label>
              <div className="row">
                <label>
                  Emphasis
                  <select
                    value={paragraph.emphasis}
                    onChange={(event) =>
                      updateParagraph(index, { emphasis: event.target.value as ParagraphPlan["emphasis"] })
                    }
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
                <label>
                  Role
                  <select
                    value={paragraph.desired_role}
                    onChange={(event) =>
                      updateParagraph(index, {
                        desired_role: event.target.value as ParagraphPlan["desired_role"]
                      })
                    }
                  >
                    <option value="intro">Intro</option>
                    <option value="body">Body</option>
                    <option value="transition">Transition</option>
                    <option value="evidence">Evidence</option>
                    <option value="conclusion">Conclusion</option>
                  </select>
                </label>
              </div>
              <div className="range-grid">
                <label>
                  Sentences <span>{paragraph.sentence_count_min ?? 2}-{paragraph.sentence_count_max ?? 4}</span>
                  <input
                    min={1}
                    max={8}
                    type="range"
                    value={paragraph.sentence_count_min ?? 2}
                    onChange={(event) =>
                      updateParagraph(index, {
                        sentence_count_min: Math.min(Number(event.target.value), paragraph.sentence_count_max ?? 4)
                      })
                    }
                  />
                  <input
                    min={1}
                    max={10}
                    type="range"
                    value={paragraph.sentence_count_max ?? 4}
                    onChange={(event) =>
                      updateParagraph(index, {
                        sentence_count_max: Math.max(Number(event.target.value), paragraph.sentence_count_min ?? 2)
                      })
                    }
                  />
                </label>
                <label>
                  Words / sentence{" "}
                  <span>{paragraph.words_per_sentence_min ?? 10}-{paragraph.words_per_sentence_max ?? 22}</span>
                  <input
                    min={5}
                    max={32}
                    type="range"
                    value={paragraph.words_per_sentence_min ?? 10}
                    onChange={(event) =>
                      updateParagraph(index, {
                        words_per_sentence_min: Math.min(Number(event.target.value), paragraph.words_per_sentence_max ?? 22)
                      })
                    }
                  />
                  <input
                    min={8}
                    max={45}
                    type="range"
                    value={paragraph.words_per_sentence_max ?? 22}
                    onChange={(event) =>
                      updateParagraph(index, {
                        words_per_sentence_max: Math.max(Number(event.target.value), paragraph.words_per_sentence_min ?? 10)
                      })
                    }
                  />
                </label>
              </div>
              <div className="point-editor">
                <div className="point-head">
                  <span>Important points</span>
                  <button
                    className="icon-button ghost"
                    data-testid={`add-point-${index}`}
                    type="button"
                    title="Add important point"
                    onClick={() => addParagraphPoint(index)}
                  >
                    <Plus size={14} />
                  </button>
                </div>
                {(paragraph.important_points ?? []).map((point, pointIndex) => (
                  <div
                    className="point-chip"
                    data-testid={`point-chip-${index}`}
                    key={pointIndex}
                    style={cssVarStyle({ "--point-color": POINT_COLORS[pointIndex % POINT_COLORS.length] })}
                  >
                    <textarea
                      aria-label={`Paragraph ${index + 1} important point ${pointIndex + 1}`}
                      placeholder="Important point"
                      rows={2}
                      value={point}
                      onChange={(event) => updateParagraphPoint(index, pointIndex, event.target.value)}
                    />
                    <button
                      className="icon-button ghost"
                      type="button"
                      title="Remove important point"
                      onClick={() => removeParagraphPoint(index, pointIndex)}
                    >
                      <X size={13} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="rewrite-box">
          <p className="eyebrow">Selected function</p>
          {selected ? (
            <>
              <div className="annotation-card active">
                <h3>{selected.label}</h3>
                <p>{selected.message}</p>
                <small>
                  {selectedSelector?.kind} · {selectedSelector?.char_start}-{selectedSelector?.char_end}
                </small>
              </div>
              <label>
                Rewrite instruction
                <textarea
                  data-testid="rewrite-instruction"
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                />
              </label>
              <div className="button-row">
                <button
                  className="command"
                  data-testid="rewrite-button"
                  disabled={busy || hasUnsavedDraft}
                  onClick={rewrite}
                >
                  <Wand2 size={16} /> Rewrite
                </button>
                <button className="command secondary" disabled={busy} onClick={() => setSuggestion(null)}>
                  <RotateCcw size={16} /> Clear
                </button>
              </div>
            </>
          ) : (
            <p>Select a highlighted span after analysis.</p>
          )}
          {suggestion ? (
            <div className="suggestion" data-testid="rewrite-suggestion">
              <p className="eyebrow">Suggested replacement</p>
              <p>{suggestion.replacement_markdown}</p>
              <small>{suggestion.rationale}</small>
              <div className="button-row">
                <button
                  className="command"
                  data-testid="apply-button"
                  disabled={busy || hasUnsavedDraft}
                  onClick={applyRewrite}
                >
                  <Highlighter size={16} /> Apply
                </button>
                <button className="command danger" disabled={busy} onClick={rejectRewrite}>
                  Reject
                </button>
              </div>
            </div>
          ) : null}

          <div className="annotation-list">
            {visibleAnnotations.map((annotation) => (
              <button
                className={`annotation-card ${annotation.id === selected?.id ? "active" : ""}`}
                key={annotation.id}
                onClick={() => selectAnnotation(annotation)}
              >
                <h3>{annotation.label}</h3>
                <p>{annotation.message}</p>
                <small>{annotation.importance}</small>
              </button>
            ))}
          </div>
        </div>
      </aside>
    </main>
  );
}
