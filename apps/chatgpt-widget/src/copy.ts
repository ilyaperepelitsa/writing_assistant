// Every string the interface says lives here (5.10): one place to read for tone, one place to
// change. Components import from this file and never write a sentence of their own.

export const NAMES = {
  openEditor: "Open editor",
  copyDraft: "Copy draft",
  copyWithSources: "Copy with sources",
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
  askToFindSupport: "Ask ChatGPT to find support",
  quoteFromSource: "Quote from a source",
  confirm: "Confirm",
  remove: "Remove",
  keep: "Keep",
  moveUp: "Move up",
  moveDown: "Move down",
  makeTopLevel: "Make it a top-level point",
  showInDraft: "Show in the draft",
  putBack: "Put it back in the draft",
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
  style: "Style",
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
  already_current: "That is already the current version.",
  unknown_checkpoint: "That version is not in the history any more.",
  label_too_long: "A name can be up to 40 characters.",
};

export const DOC_TYPE_NAMES: Record<string, string> = {
  email: "Email",
  cover_letter: "Cover letter",
};

export const NOTICES = {
  draftUpdated: "Draft updated.",
  draftCopied: "Draft copied.",
  sourcesCopied: "Draft copied with sources.",
  noDraftToCopy: "There is no draft to copy yet.",
  named: "Named.",
  nameRemoved: "Name removed.",
  nothingRewritten: "Nothing needed rewriting.",
  cannotConnect: "These two cannot be connected.",
  connectedAlready: "These two are connected already.",
  cannotDisconnect: "This link cannot be removed.",
  askedChatGpt: "Asked ChatGPT. Its answer comes in the conversation.",
  askedByPaste: "This host cannot send it for you. The request is copied: paste it into the conversation.",
  refreshed: "Updated. This is the latest version.",
} as const;

/** What the board tells the model after the writer changed the graph on it (4.6): a courtesy, the version check is the guarantee. */
export const editedOnBoard = (version: number) =>
  `The writer edited the graph on the board. It is now version ${version}. Read it again before changing it.`;

/** The follow-up message of "Ask ChatGPT to find support" (4.6), sent as the writer. */
export const askForSupport = (pointText: string) =>
  `In the writing graph, find support for the point "${pointText}" in my notes. Quote the exact words. If my notes do not say it, add a gap that asks me for it.`;

/** "Restored version 4 as version 9." (8.4): the version brought back, and the new one that is the restore. */
export const restoredNotice = (from: number, to: number) => `Restored version ${from} as version ${to}.`;

/** The History panel's words (8.4). */
export const HISTORY_COPY = {
  button: "History",
  title: "History",
  current: "Current",
  loading: "Opening the history.",
  empty: "Nothing has been saved yet.",
  close: "Close history",
  compare: "Compare with current",
  restore: "Restore this version",
  name: "Name this version",
  nameLabel: "Name",
  namePlaceholder: "Sent to Dana",
  nameHint: "Enter saves. Escape cancels.",
  confirmRestore: "Restore",
  cancel: "Cancel",
  restoreAsk: (seq: number) => `Restore version ${seq}? The current version stays in the history.`,
  version: (seq: number) => `Version ${seq}`,
  versions: "Versions",
  chartLabel: "Words over time",
  pick: "Pick a version to compare it, restore it or give it a name.",
  comparing: (seq: number) => `Version ${seq} compared with the current version`,
  noDifference: "Nothing differs between these two versions.",
  draftHeading: "Draft",
  graphHeading: "Graph",
  styleHeading: "Style",
  unchanged: (n: number) => `${plural(n, "paragraph", "paragraphs")} unchanged.`,
  elsewhere: "Not under a point",
  goneThread: "A point that is no longer there",
  /** What happened to a paragraph or a node between the two versions, in a word. */
  change: {
    added: "added",
    removed: "removed",
    rewritten: "rewritten",
    edited: "edited",
    moved: "moved",
    restyled: "restyled",
    basis: "basis changed",
    unchanged: "unchanged",
  },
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
  cited: "Cited in the draft",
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

/** The choices of the role popover: what a node becomes, and one line on what that means (2.5, 5.6). */
export const ROLE_COPY = {
  heading: "What this becomes",
  paragraph: { label: "Its own paragraph", leads: (n: number) => `Leads paragraph ${n}.`, other: "Written as a paragraph of its own." },
  sentenceOfOpening: { label: "One sentence in the opening", note: "Folded into the first paragraph." },
  sentence: { label: "One sentence in its paragraph", note: "Written into the paragraph it belongs to." },
  bullet: { label: "A bullet in its paragraph", note: "Listed under the paragraph's text." },
  backing: { label: "Backs it, not written out", note: "Kept as support, not written." },
  omit: { label: "Leave it out of this draft", note: "Kept here, not written." },
  opening: { label: "Opening paragraph", note: "The main point leads the draft." },
  closing: { label: "Closing paragraph", note: "The ask closes the draft." },
} as const;

/** The words of "Length and style" (5.6) and of the document's Style sheet. */
export const STYLE_COPY = {
  heading: "Length and style",
  /** The button of a node that is written inside a paragraph and so has no paragraph length. */
  short: "Style",
  paragraphLength: "Paragraph length",
  sentencesFor: "Sentences for this",
  words: "Words in a sentence",
  support: "Support wanted",
  note: "Note for the writer",
  notePlaceholder: "Lead with the number.",
  reset: "Reset to document",
  sentences: "sentences",
  pieces: "pieces",
  wordsUnit: "words",
  /** The popover's own name for a screen reader, and the buttons of a stepper. */
  lower: (what: string) => `Lower end of ${what}`,
  higher: (what: string) => `Upper end of ${what}`,
  less: "Less",
  more: "More",
  sheet: {
    heading: "Style",
    brief: "How should this sound?",
    briefPlaceholder: "Direct. No hedging. Short words.",
    length: "Length of the draft",
    paragraphLength: "Paragraph length",
    words: "Words in a sentence",
    support: "Support per point",
    greeting: "Greeting",
    signOff: "Sign-off",
    apply: "Apply",
    cancel: "Cancel",
    hint: "Every paragraph is marked out of date until you update the draft.",
  },
} as const;

/** The tray under the board for what the server keeps but does not write (2.4, 5.7). */
export const CONNECT_COPY = {
  heading: "Not connected",
  note: "Not connected, so not written.",
  connect: "Connect to…",
  topLevel: "Top-level point",
  under: (place: number, text: string) => `Under point ${place}: ${text}`,
  /** "and 2 more that hang from it" after a point or support that carries others. */
  carries: (n: number) => `${n} more ${n === 1 ? "piece hangs" : "pieces hang"} from it and will come too.`,
  kind: { point: "Point", evidence: "Support", gap: "Missing detail" },
};

/** Picking words from a source to back a point (5.7): the line in the drawer and its two buttons. */
export const QUOTE_COPY = {
  hint: "Select any passage to use it as support.",
  chosen: (words: number) => `${words} ${words === 1 ? "word" : "words"} selected.`,
  /** The passage is chosen first: the point to back is picked next. */
  next: "Now choose “Quote from a source” on the point it backs.",
  /** The point is chosen first: the passage is picked next. */
  waiting: (point: string) => `Select a passage to back: “${point}”`,
  ready: (words: number, point: string) =>
    `${words} ${words === 1 ? "word" : "words"} selected to back: “${point}”`,
  use: "Use this",
  cancel: "Cancel",
};

/** What the board does not check (06 6.8): said where the writer can read it, not left to the README. */
export const HELP_COPY = {
  button: "Help",
  title: "What this board does and does not check",
  limits: [
    {
      lead: "A quote proves words, not meaning.",
      body: "It shows the words are in the source. It does not show that your sentence follows from them.",
    },
    {
      lead: "Numbers are checked as digits.",
      body: "The check reads figures written in digits. “Seven years” is your arithmetic, so check it yourself.",
    },
    {
      lead: "The plain writer is plain.",
      body: "It puts your own sentences in order, so the draft is correct and traceable but reads like notes. ChatGPT or a model writer can make it read better; the same checks run on whatever they write.",
    },
    {
      lead: "One kind of message.",
      body: "There are no sections, headings or citations here. It is for a message of about five paragraphs, not a report.",
    },
    {
      lead: "Not yet seen in ChatGPT.",
      body: "Until it has been run there, “works in ChatGPT” is a reading of the documentation.",
    },
  ],
};

/** The map and its three modes (8.3). */
export const MAP_COPY = {
  /** What a node is called when a screen reader reads an edge's two ends. */
  kind: {
    source: "Source",
    evidence: "Support",
    gap: "Missing detail",
    point: "Point",
    main_point: "Main point",
    ask: "Ask",
    requirement: "Requirement",
  },
  /** The basis of a piece of support quoted from a source. */
  quoted: "Quoted",
  /** What an edge says between its two ends. */
  relation: {
    supports: "supports",
    addresses: "answers",
    leads_to: "leads to",
    needs: "needs",
    quote: "is quoted in",
  },
} as const;

/** The three ways to look at one graph (8.3), and the words of the map's and the document's own parts. */
export const MODE_COPY = {
  label: "View",
  board: "Board",
  map: "Map",
  document: "Document",
} as const;

export const MAP_UI = {
  label: "Map of the graph",
  tools: "Map controls",
  fit: "Fit",
  tidy: "Tidy",
  zoomIn: "Zoom in",
  zoomOut: "Zoom out",
  disconnect: "Disconnect",
  /** The strip under the map, which holds the picked node whole. */
  detail: "The selected node",
  /** What the detail strip says while no node is picked. */
  nothingPicked: "Select a node to read it in full.",
  edgePicked: (description: string) => `Link selected: ${description}`,
  /** The words on a node that has none of its own yet. */
  nothingYet: "nothing yet",
  moreActions: (text: string) => `${NAMES.moreActions}: ${text}`,
  editNode: (text: string) => `Edit: ${text}`,
} as const;

export const DOC_COPY = {
  label: "The document",
  reference: (n: number) => `Source ${n}`,
  sources: "Sources",
  noSources: "Nothing in this draft is quoted from a source.",
  stated: "Stated by the writer, no source",
  checklist: "What the posting asks for",
  answeredIn: (place: number) => `Answered in paragraph ${place}`,
  notAnswered: "Not answered yet",
  receipts: "What this paragraph rests on",
  noPoint: "Not tied to a point",
} as const;

