<!-- codex-project-memory:start -->
Project Memory is the default context layer for this repository.

- A `<project-memory-preflight>` block (durable repo memory, directions, ecosystem constraints, structure links) is auto-injected on every prompt. Read its `consult_first` shortlist before broader exploration; for touched files, deepen with `.codex-memory/context --task "..." --path repo/relative/file`.
- Preflight constraints are binding: approved/rejected directions are mandatory planning constraints (never revive a rejected direction without explicit approval; update progress after meaningful work); ecosystem ownership/anti-dup constraints are mandatory before introducing a module, service boundary, or capability — prefer integrating another repo's capability over duplicating it.
- Answer memory questions through the `.codex-memory/` wrappers (`context`, `query`, `features`, `authoring`, `delta`, `slim`); do not read `graph.json` or scan `.codex-memory/` by hand. `summary.md` is the fallback when the preflight is insufficient.
- Run verbose commands (tests, builds, large diffs/logs) via `.codex-memory/slim -- <command>`: it prints a failure-focused slice and keeps the full log under `.codex-memory/logs/`.
- If repo memory is sparse or stale, author it: `.codex-memory/authoring repo-packet` or `.codex-memory/authoring focus-packet --path ... --task "..."`, then `.codex-memory/authoring apply --input <json-file>`.
- After meaningful work, record durable facts, decisions, risks, and open questions; if `.codex-memory/delta pending` reports paths, run `.codex-memory/delta auto --task "..."`.
- Use the `sequential-critic` skill for high-risk or low-confidence tasks.
<!-- codex-project-memory:end -->
