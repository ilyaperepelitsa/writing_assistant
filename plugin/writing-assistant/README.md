# Writing Assistant (plugin package)

Plan an email or a cover letter as a graph of points and evidence, then write it so every sentence
can be traced to the words it rests on. The graph is the writer's; the model proposes, the writer
decides.

This folder is what is submitted for review. The server it points at is in
`services/assistant-api/writing_graph_mcp/`, and the board it shows is built from `apps/chatgpt-widget/`.

## What is in it

| File | What it is |
|---|---|
| `plugin.json` | The listing: name, description, default prompts, colours, icons, and the review test cases (five that should call the tools, three that should not). |
| `mcp.json` | The one public MCP server, `streamable-http`, no sign-in, no key, no headers. The URL is a placeholder, `https://<public host>/mcp`, until a host exists. |
| `skills/writing-assistant/SKILL.md` | When to reach for the graph, and the rules of honesty. |
| `skills/writing-assistant/agents/openai.yaml` | Declares the dependency on the server. |
| `assets/` | `logo.png`, `logo-dark.png`, `composer-icon.svg`, `composer-icon-dark.svg`. The same glyph in each: one main point over two supports. |

The package carries no `apps` or `hooks` key: a package that has them cannot be submitted. Skills come
from `skills/` and the server from `mcp.json`.

`services/assistant-api/tests/test_plugin_package.py` keeps the files honest. It checks the manifest
against the published schema and the submission limits, that the skill names every tool the model can see
and none it cannot, and that the skill, `agents/openai.yaml` and the server's own instructions use only
words the server defines.

## Fields left for the owner

These are decisions, not build steps, so they are not in `plugin.json`:
`developerName`, `category` (the allowed list is not stated on the submission page),
`websiteURL`, `supportURL`, `privacyPolicyURL`, `termsOfServiceURL`, `license`, and
`review.demo_recording_url`. The URL in `mcp.json` and `agents/openai.yaml` is set once a public host
exists.

## Limits, said out loud

These are true of the design, not defects of a build.

- **Presence, not entailment.** A quote proves the words are in the source. It does not prove the
  writer's sentence follows from them.
- **Number words are not checked.** "Seven years" is the writer's own arithmetic from two dates. The
  number check reads digits only.
- **The plain writer is plain.** Its draft is the writer's own sentences in order. It is correct and
  traceable, and it reads like notes. Better prose needs ChatGPT (`submit_draft`) or the server's model
  writer, and both go through the same validator.
- **Two document types.** The graph model has no notion of sections, headings or citations. It is for a
  message of five paragraphs, not a report.
- **Nothing in ChatGPT has been observed yet.** Until the owner has run the steps in
  `docs/plans/writing-graph-plugin/HANDOVER.md`, "works in ChatGPT" is a reading of the documentation.
  What has been run is the server, the board on the dev page, and the board in the MCP Apps reference host.
