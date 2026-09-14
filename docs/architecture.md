# Writing Assistant Architecture

This project is desktop-first and web-portable. The default runtime mirrors the
local Speech Sessions pattern:

- `apps/web`: Next.js UI.
- `apps/desktop`: Tauri v2 shell.
- `services/assistant-api`: FastAPI sidecar.
- `packages/contracts`: shared contract types and generated JSON Schema.
- `packages/ui-core`: deterministic text anchoring and rewrite application.

The frontend talks to the assistant service through HTTP contracts only. Tauri
owns native windowing and packaged sidecar supervision; it does not own writing
domain logic. This keeps a later Vercel version possible by pointing the same UI
at a hosted assistant API.

The document model is schema-first: a content plan controls what should be said,
while stand-off annotations point to exact text ranges for review and localized
rewrites. Accepted rewrites create a new revision id. Stale selectors are
rejected instead of silently rewriting the wrong text.
