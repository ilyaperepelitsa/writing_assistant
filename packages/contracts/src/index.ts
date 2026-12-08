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
  graph?: WritingGraph | null;
  graph_draft?: GraphDraft | null;
};

// The writing graph (plan part 2), mirrored by hand from assistant_api/graph.

export type DocType = "email" | "cover_letter";
export type NodeKind = "main_point" | "point" | "evidence" | "requirement" | "ask" | "gap";
export type Relation = "supports" | "addresses" | "leads_to" | "needs";
export type Producer = "writer" | "model" | "system";
export type Basis = "quoted" | "stated" | "unconfirmed";
export type DocRole =
  | "auto"
  | "opening"
  | "paragraph"
  | "sentence"
  | "bullet"
  | "backing"
  | "closing"
  | "placeholder"
  | "omit";
export type SourceKind = "notes" | "resume" | "job_posting" | "chat" | "other";
export type Person = "first_singular" | "first_plural";

export type IntRange = { min: number; max: number };

export type NodeStyle = {
  note: string;
  sentences?: IntRange | null;
  words_per_sentence?: IntRange | null;
  support?: IntRange | null;
  emphasis?: Emphasis | null;
};

export type StyleBrief = {
  brief: string;
  person: Person;
  target_words: IntRange;
  paragraphs_max: number;
  sentences_per_paragraph: IntRange;
  words_per_sentence: IntRange;
  support_per_point: IntRange;
  greeting: string;
  sign_off: string;
};

export type SourceText = {
  id: string;
  label: string;
  kind: SourceKind;
  text: string;
  text_sha256: string;
  added_by: Producer;
  created_at: string;
};

export type QuoteRef = {
  source_id: string;
  exact: string;
  char_start: number;
  char_end: number;
  prefix: string;
  suffix: string;
  span_sha256: string;
};

export type GraphNode = {
  id: string;
  kind: NodeKind;
  text: string;
  label: string;
  doc_role: DocRole;
  position: number;
  style: NodeStyle;
  quote?: QuoteRef | null;
  basis?: Basis | null;
  thread?: number | null;
  producer: Producer;
  created_at: string;
  updated_at: string;
};

export type GraphEdge = {
  id: string;
  source: string;
  target: string;
  relation: Relation;
  producer: Producer;
};

export type WritingGraph = {
  schema_version: 1;
  doc_type: DocType;
  version: number;
  title: string;
  reader: string;
  style: StyleBrief;
  sources: SourceText[];
  nodes: GraphNode[];
  edges: GraphEdge[];
};

export type Issue = { code: string; message: string; node_id?: string | null; change?: number | null };

// The stored draft and its map (3.4).

export type ParagraphWriter = "system" | "plain" | "openai" | "host" | "manual";
export type ParagraphRole = "greeting" | "opening" | "body" | "closing" | "sign_off";

export type DraftLink = { evidence_id: string; phrase: string; char_start: number; char_end: number };

export type DraftSentence = {
  id: string;
  node_id: string | null;
  selector: TextSelector;
  links: DraftLink[];
  placeholders: string[];
  added: [number, number][];
  words: number;
  link_lost: boolean;
};

export type DraftParagraph = {
  id: string;
  owner_id: string | null;
  role: ParagraphRole;
  thread: number | null;
  fingerprint: string;
  char_start: number;
  char_end: number;
  sentences: DraftSentence[];
  writer: ParagraphWriter;
  composed_at: string;
};

export type GraphDraft = {
  graph_version: number;
  revision_id: string;
  text: string;
  paragraphs: DraftParagraph[];
  previous: Record<string, string>;
};

export type ParagraphStatus = "fresh" | "stale" | "new" | "removed";
export type OverallStatus = "none" | "in_sync" | "reordered" | "out_of_date";

export type DraftStatus = {
  overall: OverallStatus;
  paragraphs: Record<string, ParagraphStatus>;
  manual: string[];
};

export type ComposeIssue = { code: string; paragraph_id: string; node_id?: string | null; message: string };

export type DraftUpdate = {
  revision_id: string;
  changed: string[];
  kept: string[];
  removed: string[];
  rejected: { id: string; errors: ComposeIssue[] }[];
  words: number;
  findings: Finding[];
};

// The outline (3.2) and findings (2.9).

export type UnitRole = "lead" | "sentence" | "bullet" | "backing" | "placeholder";

export type OutlineUnit = {
  node_id: string;
  kind: NodeKind;
  role: UnitRole;
  text: string;
  quotes: string[];
  evidence_ids: string[];
  addresses: string[];
  gap_labels: string[];
  gap_ids: string[];
  sentences: IntRange;
  words_per_sentence: IntRange;
  note: string;
};

export type OutlineParagraph = {
  id: string;
  owner_id: string | null;
  role: ParagraphRole;
  thread: number | null;
  becomes: string;
  units: OutlineUnit[];
  sentences: IntRange;
  words_per_sentence: IntRange;
  notes: string[];
  planned_words: number;
  fingerprint: string;
  emphasis: Emphasis;
  literal?: string | null;
};

export type Outline = {
  paragraphs: OutlineParagraph[];
  planned_words: number;
  unplaced: string[];
  parked: string[];
};

export type FindingCode =
  | "no_support"
  | "requirement_unaddressed"
  | "quote_invalid"
  | "open_gap"
  | "unconfirmed_evidence"
  | "support_below_target"
  | "support_above_target"
  | "number_not_in_source"
  | "unplaced"
  | "over_budget"
  | "too_many_paragraphs"
  | "length_under"
  | "length_over"
  | "sentence_out_of_range"
  | "link_lost";
export type Severity = "problem" | "open" | "hint";

export type Finding = {
  code: FindingCode;
  severity: Severity;
  node_id?: string | null;
  paragraph_id?: string | null;
  sentence_id?: string | null;
  message: string;
  action?: string | null;
};

export type FindingCounts = {
  problems: number;
  open: number;
  hints: number;
  by_code: Record<string, number>;
  top: string[];
};

// What the card, the model and the board are shown (4.4).

export type PointStatus = "backed" | "open" | "bare" | "parked" | "unplaced";
export type RequirementStatus = "answered" | "claimed" | "unanswered";
export type BoardMode = "board" | "map" | "document";
export type ComposerName = "plain" | "openai";

export type SupportCount = { have: number; open: number; want_min: number; want_max: number };

export type PointSummary = {
  id: string;
  text: string;
  thread: number | null;
  status: PointStatus;
  becomes: string;
  support: SupportCount;
};

export type GraphSummary = {
  session_id: string;
  version: number;
  doc_type: DocType;
  title: string;
  reader: string;
  main_point: string;
  points: PointSummary[];
  ask: { text: string; open: number };
  requirements: { answered: number; claimed: number; unanswered: number } | null;
  findings: FindingCounts;
  draft: { status: OverallStatus; words: number; target: IntRange; out_of_date: number };
  mode?: BoardMode | null;
};

export type GraphResult = {
  summary: GraphSummary;
  created: Record<string, string>;
  issues: Issue[];
  out_of_date: string[];
};

export type DraftResult = { summary: GraphSummary; update: DraftUpdate; text: string };

export type BoardView = {
  session_id: string;
  version: number;
  graph: WritingGraph;
  outline: Outline;
  roles: Record<string, string>;
  status: Record<string, PointStatus | RequirementStatus>;
  support: Record<string, SupportCount>;
  findings: Finding[];
  draft: GraphDraft | null;
  draft_status: DraftStatus;
  summary: GraphSummary;
  writers: ComposerName[];
  labels: { ask: string; requirements: string };
};
