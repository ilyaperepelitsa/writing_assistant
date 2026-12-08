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

/** How many quotes a source gives and the paragraph labels that use them (8.5). */
export type SourceUse = { quotes: number; paragraphs: string[] };

export type BoardView = {
  session_id: string;
  version: number;
  graph: WritingGraph;
  outline: Outline;
  roles: Record<string, string>;
  status: Record<string, PointStatus | RequirementStatus>;
  support: Record<string, SupportCount>;
  source_use: Record<string, SourceUse>;
  findings: Finding[];
  draft: GraphDraft | null;
  draft_status: DraftStatus;
  summary: GraphSummary;
  writers: ComposerName[];
  labels: { ask: string; requirements: string };
};

// Version history (8.4): mirrored by hand from assistant_api/graph/history.py.

export type HistoryCause = "create" | "change" | "draft" | "restore";
export type HistoryChannel = "model" | "board" | "web" | "server";

/** A checkpoint without its snapshots: what the History drawer lists, newest first. */
export type CheckpointSummary = {
  seq: number;
  at: string;
  cause: string;
  channel: string;
  summary: string;
  label: string | null;
  graph_version: number;
  words: number | null;
  restored_from: number | null;
};

export type EdgeRef = { source: string; target: string; relation: Relation };

export type NodeChange = {
  id: string;
  kind: NodeKind;
  thread: number | null;
  change: "added" | "removed" | "edited" | "moved" | "restyled" | "basis";
  before: string | null;
  after: string | null;
};

export type DiffRun = { op: "same" | "removed" | "added"; text: string };

export type ParagraphDiff = {
  paragraph_id: string;
  label: string;
  change: "added" | "removed" | "rewritten" | "moved" | "unchanged";
  runs: DiffRun[];
};

export type HistoryCompare = {
  from_seq: number;
  to_seq: number;
  nodes: NodeChange[];
  edges_added: EdgeRef[];
  edges_removed: EdgeRef[];
  style: string[];
  paragraphs: ParagraphDiff[];
  words: [number | null, number | null];
  summary: string;
};

export type HistoryRead = {
  session_id: string;
  current_seq: number;
  entries: CheckpointSummary[];
  compare: HistoryCompare | null;
};

/** What `get_writing_graph` returns when asked only for the draft with its numbered sources (8.5). */
export type DraftWithSources = { summary: GraphSummary; draft_with_sources: string | null };

// Change sets (2.10): what `board_edit` takes. Mirrored by hand from assistant_api/graph/models.py.

export type QuoteIn = { source: string; exact: string; prefix?: string; suffix?: string };

export type Change =
  | { op: "add_source"; ref?: string | null; label: string; kind: SourceKind; text: string }
  | {
      op: "add_point";
      ref?: string | null;
      text: string;
      parent: string;
      after?: string | null;
      addresses?: string[];
      doc_role?: DocRole;
      style?: NodeStyle | null;
      label?: string;
    }
  | {
      op: "add_evidence";
      ref?: string | null;
      text: string;
      supports: string[];
      quote?: QuoteIn | null;
      after?: string | null;
      doc_role?: DocRole;
    }
  | { op: "add_requirement"; ref?: string | null; text: string; quote?: QuoteIn | null }
  | { op: "add_gap"; ref?: string | null; on: string; label: string; question: string }
  | {
      op: "edit";
      id: string;
      text?: string | null;
      label?: string | null;
      doc_role?: DocRole | null;
      quote?: QuoteIn | null;
      clear_quote?: boolean;
    }
  | { op: "set_style"; id?: string | null; style: Record<string, unknown> }
  | { op: "move"; id: string; to?: string | null; after?: string | null; first?: boolean }
  | { op: "connect"; source: string; target: string; relation: Relation }
  | { op: "disconnect"; source: string; target: string; relation: Relation }
  | { op: "fill_gap"; id: string; text: string; quote?: QuoteIn | null }
  | { op: "confirm"; id: string }
  | { op: "remove"; id: string; children?: "detach" | "delete" }
  | { op: "set_document"; title?: string | null; reader?: string | null };
