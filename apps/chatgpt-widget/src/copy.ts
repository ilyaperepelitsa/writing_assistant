// Every string the interface says lives here (5.10): one place to read for tone, one place to
// change. Components import from this file and never write a sentence of their own.

export const NAMES = {
  openEditor: "Open editor",
  copyDraft: "Copy draft",
  showChanges: "Show changes",
  showAdded: "Show words not in your graph",
  nothingChanged: "The last update changed nothing here.",
  noAddedWords: "Every word of this draft comes from your graph.",
  updateDraft: "Update draft",
  writeDraft: "Write draft",
  mainPoint: "Main point",
  point: "Point",
  support: "Support",
  ask: "Ask",
  becomes: "Becomes",
  youSay: "You say",
  because: "Because",
  structure: "Structure",
  draft: "Draft",
  addPoint: "Add a point",
  addSupport: "Add support",
  confirm: "Confirm",
  remove: "Remove",
  keep: "Keep",
  moveUp: "Move up",
  moveDown: "Move down",
  moreActions: "More actions",
  tryAgain: "Try again",
  saving: "Saving…",
  changedSinceDraft: "Changed since the draft was written",
  nothingBacks: "Nothing backs this yet.",
  firstReason: "What is the first reason?",
  noDraft: "There is no draft yet.",
  writing: "Writing…",
  upToDate: "Up to date",
  sources: "Sources",
  trace: "Where this came from",
  closeTrace: "Close",
  orderChanged: "Paragraph order changed",
  outOfDate: "Out of date. Update draft to rewrite this paragraph.",
  notWritten: "Not written yet. Update draft to write this paragraph.",
  editedByHand: "Edited by hand",
  unbacked: "Nothing backs this yet.",
} as const;

/** Every label the one primary button can show; it reserves the room of the widest (5.7). */
export const UPDATE_LABELS = [NAMES.writeDraft, NAMES.updateDraft, NAMES.writing, NAMES.upToDate] as const;

/** What a trace says when there is no evidence to show (5.3). */
export const TRACE_NOTES = {
  fixed: "Fixed line from Style.",
  lost: "Edited outside the graph. Update the draft to restore the link.",
  bare: "Nothing backs this yet.",
  gone: "What this sentence was written from is no longer in the graph.",
} as const;

export const SAVE_FAILED = "That did not save. Check your connection and try again.";

const ERRORS: Record<string, string> = {
  version_conflict: "The graph changed. Here is the latest.",
  unknown_session: "This graph is no longer available. Ask ChatGPT to start a new one.",
  too_many_threads: "Five points is the limit. Merge two to add another.",
  text_too_long: "That is over 600 characters. Split it into two points.",
  too_deep: "A point under a point cannot have points under it.",
  cycle: "A point cannot sit under itself.",
  role_not_allowed: "This cannot become that. Pick one of the listed options.",
  style_out_of_bounds: "Use 1 to 16 sentences and 3 to 60 words.",
  cannot_remove_required: "Every document needs a main point and an ask. Edit it instead.",
  quote_not_found: "Those words are not in the source. Select them in Sources instead.",
  quote_ambiguous: "Those words appear more than once. Select the one you mean in Sources.",
  empty_text: "Write something, or press Escape to keep what was there.",
  copy_failed: "Copying did not work here. Open the editor and copy the draft from there.",
};

export const DOC_TYPE_NAMES: Record<string, string> = {
  email: "Email",
  cover_letter: "Cover letter",
};

export const NOTICES = {
  draftUpdated: "Draft updated.",
  draftCopied: "Draft copied.",
  nothingRewritten: "Nothing needed rewriting.",
} as const;

/** Why a version of a paragraph was set aside: its own wording is shown instead. */
export const REFUSED = {
  number_not_backed: "added a number that is not in your graph",
  other: "could not be used",
} as const;

/** The sentence for an error code; anything we have no words for is a failure to save. */
export function errorCopy(code: string): string {
  return ERRORS[code] ?? SAVE_FAILED;
}

export const FINDINGS_NONE = "Every point is backed and nothing is missing.";

export const NO_STATE = "Waiting for ChatGPT to open a graph.";
export const LOADING = "Opening the graph.";

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What a requirement says about itself when its row is not the one that answers it (5.5). */
export const REQUIREMENT_COPY = {
  claimed: "Its point has no support yet",
  noPoint: "No point answers this yet.",
  answers: "Answers: ",
  moveUnder: "Move under…",
  /** The mark's name for a screen reader: what state the requirement is in. */
  state: {
    answered: "Answered",
    claimed: "A point answers it, with no support yet",
    unanswered: "Not answered yet",
  },
  /** The requirement the writer clicked, and what clicking again does. */
  selectHint: "Show the points that answer this",
} as const;

/** The line under a piece of support: where it is from (5.7). */
export const EVIDENCE_FROM = {
  source: (label: string | undefined) => `From ${label ?? "a source"}`,
  stated: "You said this",
  suggested: "Suggested by ChatGPT",
  none: "Not tied to a source",
  backing: "Not written out",
  omitted: "Left out of this draft",
} as const;

/** The question under the confirm line when a point is removed. */
export function removePointLine(pieces: number): string {
  return pieces === 0
    ? "Remove this point?"
    : `Remove this point? Its ${plural(pieces, "piece", "pieces")} of support will be unconnected.`;
}

export const REMOVE_SUPPORT_LINE = "Remove this piece of support?";

/** The counter under a field close to the limit. */
export const fieldCount = (length: number) => `${length} of 600`;

/** The words of the trace panel and the sources drawer (5.6). */
export const TRACE_COPY = {
  hint: "Select a sentence to see where it came from.",
  noSources: "No sources added yet.",
  point: "Written from",
  evidence: "What backs it",
  requirements: "What the job asks for",
  missing: "Still missing",
  quoteFrom: (label: string) => `From ${label}`,
  goToGap: "Go to it on the board",
} as const;
