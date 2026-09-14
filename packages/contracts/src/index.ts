export type DetailType = "fact" | "example" | "argument" | "counterpoint" | "tone" | "constraint";
export type DetailLevel = "brief" | "normal" | "deep";
export type Importance = "low" | "medium" | "high" | "must_include";
export type Emphasis = "low" | "medium" | "high" | "critical";

export type ClarifyingDetail = {
  id?: string;
  detail_type: DetailType;
  text: string;
  detail_level: DetailLevel;
  importance: Importance;
};

export type ParagraphPlan = {
  paragraph_id?: string;
  index: number;
  theme: string;
  emphasis: Emphasis;
  details: ClarifyingDetail[];
  important_points?: string[];
  sentence_count_min?: number;
  sentence_count_max?: number;
  words_per_sentence_min?: number;
  words_per_sentence_max?: number;
  desired_role?: "intro" | "body" | "transition" | "evidence" | "conclusion";
};

export type ContentPlan = {
  paragraphs: ParagraphPlan[];
};

export type WritingContext = {
  intent: string;
  audience?: string | null;
  markdown_style: "plain" | "article" | "outline" | "proposal" | "email" | "custom";
  target_paragraph_count: number;
  important_points: string[];
  constraints: string[];
  highlight_important: boolean;
  allow_bullets: boolean;
};

export type TextSelector = {
  revision_id: string;
  kind: "document" | "paragraph" | "sentence" | "span";
  char_start: number;
  char_end: number;
  exact: string;
  paragraph_id?: string | null;
  sentence_id?: string | null;
  prefix?: string;
  suffix?: string;
};

export type Annotation = {
  id: string;
  selector: TextSelector;
  label: "clarity" | "emphasis" | "missing_detail" | "style" | "structure" | "argument";
  message: string;
  importance: "low" | "medium" | "high";
  rewrite_policy: "replace" | "expand" | "compress" | "reframe" | "preserve_meaning";
  provenance: Record<string, string>;
};

export type RewriteSuggestion = {
  id: string;
  request_id: string;
  replacement_markdown: string;
  rationale: string;
  confidence: number;
  warnings: string[];
  selector?: TextSelector | null;
  status: "pending" | "accepted" | "rejected";
};

export type WritingSession = {
  id: string;
  revision_id: string;
  title: string;
  source_markdown: string;
  context: WritingContext;
  content_plan: ContentPlan;
  annotations: Annotation[];
  rewrite_suggestions: RewriteSuggestion[];
  created_at: string;
  updated_at: string;
};
