# 1. Reuse map

What each of the three projects contributes, file by file. "Reuse" means the code is called or
extended in place. "Re-implement" means the idea is rebuilt inside this repository, because the
donor is a different repository with no licence file and with couplings we do not want.

Read date for every fact below: 2026-12-08.

| Project | Path | State read |
|---|---|---|
| Writing Assistant (base) | `/home/yamacake/mig/writing_assistant` | `master` at `d468cc0`, clean tree |
| law_firm (donor) | `/home/yamacake/PycharmProjects/law_firm` | `7f6e945`, read-only |
| ilyadays (donor) | `github.com/ilyaperepelitsa/ilyadays` | clone at `ad09668`, read-only |

## 1.1 Rules for the two donors

1. Neither donor has a `LICENSE` file or a licence field. Both belong to the same owner, so copying
   is a decision for the owner, not a legal blocker. The plan still re-implements instead of
   copying, for a technical reason: every useful function is 5 to 40 lines and sits inside a
   module that imports storage or domain types we must not bring along.
2. Do not add either donor as a dependency, submodule or path import.
3. Do not edit law_firm. Do not name this project, or any other personal project, in law_firm
   docs, comments, UI copy, changelog or plan. That rule is recorded in law_firm's own memory.
4. No legal matter data, real client data, or real personal data in fixtures. Both demos use the
   synthetic inputs in [06-demos-and-verification.md](06-demos-and-verification.md).
5. Where a function below is credited to a donor, the new code carries a one-line comment naming
   the idea ("exact unique quote, after the provenance rules of the reading-edition project"),
   not a path into another repository.

## 1.2 Writing Assistant: the base

### Reuse directly (call or extend in place)

| File | Symbols | How it is used |
|---|---|---|
| `services/assistant-api/assistant_api/models.py` | `TextSelector`, `new_id`, `now_iso` | Every drafted sentence is stored with a `TextSelector` (`kind="sentence"`, `paragraph_id`, `sentence_id`, `prefix`, `suffix`). These three symbols move to `primitives.py` and are re-exported, see 1.2.1. |
| same | `ParagraphPlan`, `ContentPlan`, `ClarifyingDetail`, `Emphasis` | The outline is projected into a `ContentPlan`, so the existing plan panel, `analyze` and `rewrite` routes keep working on graph-made drafts. The sentence and word bounds of `ParagraphPlan` (`sentence_count_min` 1 to 12, `sentence_count_max` 1 to 16, `words_per_sentence_min` 3 to 40, `words_per_sentence_max` 4 to 60) become the bounds of the new style ranges. `Emphasis` is reused as the per-node emphasis type; it moves to `primitives.py` (re-exported by `models.py`) so `graph/models.py` does not import `models.py`. |
| same | `WritingSession` | Gains two optional fields, `graph` and `graph_draft`, both defaulting to `None`. Existing stored sessions stay valid. |
| `assistant_api/anchors.py` | `locate_selector`, `apply_replacement`, `selector_for`, `AnchorMatch` | `selector_for` builds every sentence selector at assembly time. `locate_selector` is the fallback when the draft text was edited outside the graph: confidence 1.0 exact, 0.8 unique moved text, 0.7 by context, `None` means the link is lost and says so. |
| `assistant_api/storage.py` | `SessionStore.update_session(session_id, mutator)`, `transaction`, `get`, `save` | Every graph change is one `update_session` call: read, check `expected_version`, change, write, all under the file lock (`fcntl.flock`) with an atomic `os.replace`. This is what lets the plugin server run as a second process next to the desktop API. `test_session_store_preserves_concurrent_process_saves` already proves the cross-process case. |
| `assistant_api/providers.py` | `strict_openai_schema`, `OpenAIAssistantProvider._responses`, `_extract_json`, `get_provider`, env `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_WRITING_MODEL` | The server-side writer (`OpenAIComposer`) sends its strict JSON schema through the same Responses call and the same JSON extraction. No second HTTP client. |
| `assistant_api/mock_engine.py` | `analyze_session`, paragraph split `re.split(r"\n\s*\n", text)`, sentence regex `r"[^.!?\n]+[.!?]?"` | The assembled draft uses `"\n\n"` between paragraphs so the existing analyzer splits it the same way. `analyze_session` still runs on a graph-made draft. |
| `packages/ui-core/src/index.ts` | `locateSelector`, `applyReplacement`, `makeSelector`, types `TextSelector`, `AnchorMatch` | The widget checks each sentence offset with `locateSelector` before drawing underlines. A mismatch shows "The draft changed. Refresh." instead of underlining the wrong words. |
| `scripts/export_contracts.py` | `build_schema()` and `--check` | New models are added to the explicit `$defs` list. `--check` is the first gate after any model change. |
| `packages/contracts/src/index.ts` | hand-written TypeScript mirror | Gains the graph types by hand, in the same style. The widget imports them. |
| `scripts/smoke-packaged-runtime.sh` | its `playwright.sync_api` usage | Pattern for the widget browser check. Python Playwright and a Chromium build are already on this machine. |
| `tests/test_api.py` | fixture `client(tmp_path, monkeypatch)` | Pattern for the new API and MCP test fixtures: a temp data dir through `WRITING_ASSISTANT_DATA_DIR`. |

### 1.2.1 Adapt (small, behaviour-preserving changes to existing files)

| File | Change | Why | Focused check |
|---|---|---|---|
| `assistant_api/models.py` | Move `new_id`, `now_iso`, `TextSelector` into a new `assistant_api/primitives.py`; import them back at the top of `models.py` so every existing `from assistant_api.models import TextSelector` still works. | The graph models need `TextSelector`, and `WritingSession` needs the graph models. Without a third module that is a circular import. | Existing three test files pass unchanged; `python3 scripts/export_contracts.py --check` passes with the schema file untouched. Run this before adding any new field. |
| `assistant_api/models.py` | `WritingSession.graph: WritingGraph \| None = None`, `WritingSession.graph_draft: GraphDraft \| None = None`. | One stored object per piece of writing, one lock, one revision id. | New test: a session JSON written before the change still loads. |
| `assistant_api/main.py`, `PUT /sessions/{session_id}` (line 88) | The route replaces the whole session with the request body and keeps only `rewrite_suggestions` from the stored copy. Make `graph` and `graph_draft` server-owned the same way: always take them from the stored session, never from the body. | The web app round-trips the full session JSON. Without this, an open browser tab can overwrite a graph that the plugin just changed. | New test `test_session_put_preserves_graph_and_draft_map`. |
| `scripts/export_contracts.py` | Import and list `WritingGraph`, `GraphNode`, `GraphEdge`, `StyleBrief`, `NodeStyle`, `SourceText`, `QuoteRef`, `Finding`, `GraphDraft`, `BoardView`, `GraphSummary`. | `build_schema()` lists models explicitly. A model that is not listed is silently absent from the contract. | `--check` fails before regeneration and passes after `npm run contracts`. |
| `services/assistant-api/pyproject.toml` | Add `[project.optional-dependencies] plugin = ["mcp>=1.27,<2"]`, add `mcp` to `dev`, add the `writing-graph-mcp` script, and declare packages explicitly (see 1.5). | The MCP SDK is needed only by the plugin server. | `python3 -c "import writing_graph_mcp"` with `PYTHONPATH=services/assistant-api`. |
| root `package.json` | Add `apps/chatgpt-widget` to `workspaces`; scripts `build:widget`, `dev:mcp`, `verify:plugin`. | The widget is a fourth workspace. | `npm run typecheck` lists the new workspace. |
| `.gitignore` | Add `writing_graph_mcp/static/` build output and the screenshot directory under `.data/` (already ignored). | Build output stays out of git. | `git status` shows no build files after a build. |

### Leave alone

| File | Reason |
|---|---|
| `apps/desktop` (Tauri) | The plugin is a web surface. The sidecar must not grow, see 1.5. |
| `apps/web/app/page.tsx` (1009 lines, one component) and `globals.css` | The existing editor keeps its own look (paper, serif, grid). The widget lives inside ChatGPT and follows ChatGPT's rules instead. A graph page in the web app is a later step, not part of this plan's build. |
| `mock_engine.draft_from_plan`, `ensure_plan`, `suggest_rewrite` | Still used by the existing routes. The graph writer is a new module, not a rewrite of these. |

### Existing tests that guard the reused code

| Test | Guards |
|---|---|
| `tests/test_anchors.py`: `test_selector_matches_exact_revision_text`, `test_selector_can_recover_unique_moved_text`, `test_selector_rejects_missing_text` | The selector behaviour that sentence tracing depends on. |
| `tests/test_api.py`: `test_manual_draft_update_invalidates_pending_rewrite`, `test_session_store_preserves_concurrent_saves`, `test_session_store_preserves_concurrent_process_saves` | Revision ids change when the text changes; two processes can write the store. |
| `tests/test_openai_provider.py`: `install_fake_httpx`, `assert_strict_schema_subset` | Reused as helpers for the `OpenAIComposer` test (import them; do not copy them). |
| `packages/ui-core/src/index.test.ts`: "matches exact offsets first", "recovers unique moved text", "rejects stale selectors" | The same behaviour on the TypeScript side. |

## 1.3 law_firm: ideas to re-implement

Nothing is imported. Each row names the donor symbol so the reviewer can compare, and the new
home of the idea.

| Donor file and symbol | Idea | New home | Adaptation |
|---|---|---|---|
| `src/law_firm/workflows/evidence_trace.py`, `_mark_reachability(nodes, edges)` | Fixed-point propagation of two flags: a node "reaches a citation", and a node "reaches a basis" (a citation or a declared gap). | `assistant_api/graph/findings.py::mark_reachability` | Same two flags with new names: `evidence_reachable` (reaches confirmed evidence) and `basis_reachable` (reaches evidence, a declared gap, or an unconfirmed statement). A point with neither is "no support yet". A point with only the second is "waiting on you". |
| same file, `EvidenceTraceNode`, `EvidenceTraceEdge`, `TraceRelation` | Typed nodes and edges, `extra="forbid"`, a closed relation vocabulary, `producer_kind: system \| human \| model_declared`. | `assistant_api/graph/models.py` | Ten relations shrink to four (`supports`, `addresses`, `leads_to`, `needs`). `producer_kind` becomes `producer: writer \| model \| system`. |
| same file, helpers `add_node` (rejects duplicate ids), `add_edge` (dedupes on `(source, target, relation)`), `add_gap` (gap id from a hash of source id, text, category; edge `has_gap`) | A declared gap is a first-class node, attached to the claim that lacks something. | `graph/ops.py`, `graph/rules.py` | Gap ids are ordinary ids, since gaps here are edited by a person. The duplicate-edge rule and the duplicate-id rule are kept as written. |
| same file, `_short_hash`, `_fingerprint` | SHA-256 over canonical JSON: `ensure_ascii=False, sort_keys=True, separators=(",", ":")`. | `graph/evidence.py::canonical_sha256` | Used for quote span hashes and for paragraph fingerprints. |
| `src/law_firm/storage/graph/models.py`, `GraphEvidenceTracePayload.validate_graph_shape_and_scope`, `integrity_matches()` | One validator that proves the whole shape: unique node ids, unique edge ids, every edge endpoint exists. | `graph/rules.py::validate_graph` | Adds the relation matrix, acyclicity and the single-parent rule. The cross-matter scope check has no equivalent and is dropped. |
| `src/law_firm/workflows/validators.py`, `CitationValidator.resolve_locator_text`, `_CHAR_LOCATOR_RE = r"chars:(?P<start>\d+)-(?P<end>\d+)"` | A locator is an exact character range, and the quoted text must equal the source at that range. | `graph/evidence.py::resolve_locator`, `verify_quote_ref` | Same locator syntax. |
| same file, the `promote_support=False` principle | A matching span proves the words exist. It does not prove the words support the claim. | Product rule, stated in the skill and in the UI copy | The server never marks a point "supported" by reading meaning. It only counts connected evidence. The writer decides whether the evidence is good. |
| `src/law_firm/domain/models.py`, `Citation` (`locator`, `quoted_text`, `resolved_span_hash`, `support`) | The fields an exact citation needs. | `QuoteRef` in `graph/models.py` | `support` status is dropped (see the row above). |
| `tests/test_graph_traces.py` | Four test patterns: shape validation, exact quote preserved through a round trip, tampered payload fails closed, stale projection is rebuilt. | `tests/test_graph_rules.py`, `test_graph_evidence.py`, `test_graph_draft.py` | Patterns only. The donor tests need `MatterVault`, `WorkflowEngine` and `MemoryGraphStore`. |

### Checked and not extractable

| Donor | Why it stays behind |
|---|---|
| `EvidenceTraceBuilder.build` (about 800 lines) | Built around `WorkflowRun` and `ModelProvenance`. |
| `storage/graph/trace_projection.py`, `memory_store.py`, `neo4j_store.py`, `sync.py`, `routes.py` | Per-matter projection, seals, freshness checks, audit events. All of it assumes the matter vault. |
| `workflows/claim_matrix.py`, `claim_assessment.py`, `model_evidence.py` | Legal claim elements and reviewer assessments. |
| `CitationValidator` document-hash and vault provenance checks | They read sealed vault records. |
| law_firm UI (`radix`, `motion`, Tailwind 4) | No graph view exists there to reuse. |

Dependencies this brings: none. The re-implemented code needs only `pydantic`, `hashlib`, `json`
and `re`, which the base already has.

## 1.4 ilyadays: ideas to re-implement

The donor is a published reading edition where every fused statement shows which exact source
passages back which words. That is the same problem as "trace this sentence to its support".

| Donor file and symbol | Idea | New home | Adaptation |
|---|---|---|---|
| `src/lib/aurelius/domain.mjs`, `locateQuote(text, exact, prefix, suffix)` | A quote must match the source exactly once. Zero matches is "not found". Two or more is "ambiguous; add context", and the caller disambiguates with `prefix` or `suffix`. Never pick the first match silently. | `graph/evidence.py::locate_quote` | Ported to Python. Offsets are Python string indices (code points), which is what `TextSelector` already uses on the Python side. |
| same file, `validateAnchor(p, span)` | A stored span is re-checked against revision, text hash, offsets, exact text and context before it is trusted. | `graph/evidence.py::verify_quote_ref` | Source texts are append-only in the first version, so the revision check reduces to the text hash. |
| same file, `utf16ToScalar`, `scalarToUtf16`, `scalarSlice` | Offsets must mean the same thing in JavaScript (UTF-16 units) and in the stored data (scalars). | `apps/chatgpt-widget/src/lib/offsets.ts` | Needed because the server sends code-point offsets and the widget slices JavaScript strings. One function, `sliceByCodePoints(text, start, end)`, plus a test with an emoji and a combining mark. |
| same file, `invalidate(w, rid)` | When evidence changes, everything that depends on it becomes stale, transitively, and needs a person to look again. | `graph/draft.py::draft_status` | Done by comparing fingerprints instead of walking dependencies: a paragraph is stale when the fingerprint of its current brief differs from the stored one. Same effect, no dependency list to maintain. |
| same file, `applyCommand(input, command)` with `expected_version` | Every edit names the version it was made against. A late edit cannot overwrite a newer state. | `graph/ops.py::apply_changes` | `expected_version` is required on every changing tool. |
| `scripts/aurelius-constitution.py`, `span(text, quote, where)` | Whitespace-tolerant exact match: words joined by `\s+`, must match once. | `locate_quote(..., flexible_whitespace=True)` | Used for quotes that the model copies out of pasted text, where line breaks often differ. |
| same script, `words(text)` | Word count as "tokens containing a word character". | `graph/outline.py::count_words` | Same definition on both sides of the wire, so the widget and the server agree on lengths. |
| same script, `check_inferences(...)` and the `inferences` field in `content/aurelius/constitution.json` | Words that no source backs are marked as the editor's own, each with a reason. | `graph/compose.py::added_word_spans` | Changed from declared to computed: the server finds content words in a sentence that appear in neither the point nor its evidence, and marks them. No reliance on the model reporting itself. |
| same script, the build rules: each `gives` phrase must occur in the claim text; a claim needs at least two references; every unused passage is set aside with a reason; a label with no passage stays empty and says so in one sentence | Phrase-level backing, a support target, and honest emptiness. | `validate_composed` (phrase must occur exactly once in its sentence), `NodeStyle.support`, the "socket" | The "at least two references" rule becomes a per-node target that the writer can change. |
| `content/aurelius/constitution.json`, `statement.parts[{words, ids[]}]`, `claims[].support[{id, quote, gives, follows}]` | The data shape for "these words rest on these quotes". | `DraftLink{evidence_id, phrase, char_start, char_end}` | Flattened: one link per phrase. |
| `apps/aurelius/prompts/constitution-article.md` | "Colour means one thing"; at most five colours; a reserved mark for the editor's own words; one coloured underline per backing passage with a hover card of exact quotes. | Design system, [05-design-and-ui.md](05-design-and-ui.md) | Colour means the thread (one top-level point and everything under it), not the source passage. See decision D-7 in the README. |
| `scripts/aurelius-constitution.py`, `recover_five_colours` | Assign at most five colours so that neighbours differ. | `graph/outline.py::assign_threads` | Simpler here: colours are pinned to top-level points in creation order and never reassigned, and there can be at most five such points. |
| `tests/aurelius/provenance.test.mjs` | Test names to mirror: "invented quotations, changed context and changed source revisions fail"; "repeated phrases need disambiguating context"; "Unicode scalar and UTF-16 conversion preserves emoji and combining marks"; "same-topic membership alone never confers support"; "mapping unrelated or invented evidence fails"; "concurrent/repeated commands cannot overwrite a newer version"; "evidence edits invalidate an approved target and downstream wording". | `tests/test_graph_evidence.py`, `test_graph_ops.py`, `test_graph_compose.py`, `test_graph_draft.py`, `apps/chatgpt-widget/src/lib/offsets.test.ts` | Rewritten against the new model. |
| `tests/aurelius/constitution.test.mjs` | "every quote is one exact span"; "each quote names the words it backs"; "editorial readings are distinct from the exact quotations presented as evidence"; "each source passage has one of five colours". | same | Same. |

Not inspected in detail, and therefore not a source for this plan: the page renderer
`public/apps/stoic-constitution.html` and `stoic-method.html`. If their hover-card code turns out
to be worth borrowing, that is a separate review.

Dependencies this brings: none. The donor build script uses `numpy`; nothing ported here needs it.

## 1.5 New dependencies

| Dependency | Version read | Where | Why | Status |
|---|---|---|---|---|
| `mcp` (Python SDK) | 1.27.2 installed in the user site | `writing_graph_mcp` only | `FastMCP` server, Streamable HTTP | Verified locally with three runnable probes, see [04-plugin-and-mcp.md](04-plugin-and-mcp.md) section 4.3 |
| `react`, `react-dom` | 19.2 (already in `apps/web`) | `apps/chatgpt-widget` | UI | In the repo already |
| `lucide-react` | `^0.555.0` (already in `apps/web`) | widget | Outlined icons, as ChatGPT's guidelines ask | In the repo already |
| `@modelcontextprotocol/ext-apps` | 2.0.4 on npm | widget | The `App` class: handshake, tool calls, host context | API read from the docs; not yet run here. Peer deps `@modelcontextprotocol/client@^2`, `zod@^4.2`, Node 20+ |
| `esbuild` | 0.28.2 on npm | widget build | One inlined bundle | Not yet run here |
| `@writing-assistant/ui-core`, `@writing-assistant/contracts` | workspace | widget | `locateSelector`, shared types | In the repo |
| `@xyflow/react` | 13.0.3 (exact, pinned in `apps/chatgpt-widget/package.json` in S17A) | widget, Map mode only | Node-link canvas: pan, zoom, keyboard focus | Added by part 8 (8.3). Layout is the plan's own `layoutMap`, so no `dagre` or `elkjs`. Pulls in `@xyflow/system` 1.0.1 and, through it, `d3-drag`, `d3-interpolate`, `d3-selection` and `d3-zoom` (all transitive, none imported by the widget), plus `zustand`; `board.html` grew from 766,083 to 1,063,297 bytes (S17A, with the two modes) |
| `cloudflared` | latest release, checked against its published SHA-256 | developer machine, `~/.local/bin` | ChatGPT needs an HTTPS URL; a quick tunnel needs no account | Installed in S18: `cloudflared version 2026.12.0 (built 2026-12-03-14:52 UTC)` at `~/.local/bin/cloudflared`; the download's SHA-256 `55a73f40…ba3ef` matched the release's listing. Settled as D-5, see 8.6. `ngrok` is the fallback |

Considered and not chosen for the first build: `@dagrejs/dagre` or `elkjs` (automatic graph
layout; Map mode's columns are fixed, 8.3), `motion` 15 (animation; CSS and the View Transitions API cover
the three motions the design needs; decision D-4), `vite` with `vite-plugin-singlefile` (esbuild alone does the
one job), `@openai/apps-sdk-ui` 0.2.2 (a component kit; the design in part 5 is custom), Tailwind.

### Keeping the desktop sidecar unchanged

`scripts/build-sidecars.sh` freezes the API with `--collect-submodules assistant_api`. Anything
inside the `assistant_api` package is pulled into the desktop binary. Therefore:

- The graph domain code goes in `assistant_api/graph/`. It is pure Python and pydantic, and the
  desktop app may want it later.
- The MCP server goes in a sibling top-level package, `services/assistant-api/writing_graph_mcp/`,
  so the frozen sidecar never imports `mcp`.
- A flat layout with two top-level packages needs explicit discovery in `pyproject.toml`:

```toml
[tool.setuptools.packages.find]
include = ["assistant_api*", "writing_graph_mcp*"]
```

  Unverified: the current `pyproject.toml` has no `[build-system]` or setuptools table and relies
  on automatic discovery. Check `pip install -e services/assistant-api` once after the change.
  Tests do not depend on it; they run with `PYTHONPATH=services/assistant-api`.

## 1.6 What each choice costs

| Choice | Cost |
|---|---|
| Store the graph inside `WritingSession` | One three-symbol move (`primitives.py`), one route change (`PUT`), and the session JSON grows. In return: one lock, one revision id, and the existing concurrency tests cover it. |
| Second process for the plugin server | One more port (8811) and one more start command. In return: the desktop sidecar is untouched and the plugin can be deployed alone. |
| Re-implement donor ideas | About 250 lines of Python and 40 of TypeScript, with their own tests. In return: no cross-repository coupling. |
| Custom widget instead of a canvas library | The layout code is ours to write (a CSS grid, no measuring). In return: a small bundle, full control of the look, and no dependency on a major version newer than anyone here has used. |
