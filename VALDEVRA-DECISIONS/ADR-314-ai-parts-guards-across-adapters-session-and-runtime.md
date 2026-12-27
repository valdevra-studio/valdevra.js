# ADR-314: Malformed AI Message Parts Guards Across Core, Model Adapters, Session Estimators, LlmAgent & Server Runtime

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `@valdevra/ai-core`, `@valdevra/ai-models`, `@valdevra/ai-agents`, server AI runtime

## Context

Following `ADR-313` (which hardened `router.ts` and `openai.ts`), a targeted audit of all remaining `.parts.<method>` and `for (const ... of *.parts)` loops across `src/valdevra/` identified unguarded assumptions that `parts` is always an array of non-null objects with string `text`, `mimeType`, `dataBase64`, `fileUri`, and `name` fields:

1. `src/valdevra/ai/types.ts` — `extractTextFromParts()` iterated `parts` directly and read `part.type` and `part.text.length` without guarding non-array inputs, null/primitive entries, or non-string `text`.
2. `src/valdevra/ai/models/anthropic.ts`, `gemini.ts`, and `ollama.ts` — message mappers iterated `msg.parts` directly; `ollama.ts` called `part.mimeType.startsWith('image/')` without verifying `typeof part.mimeType === 'string'`, and all three forwarded non-string text/media fields.
3. `src/valdevra/ai/agents/session.ts` — `estimatePartTokens()`, `estimateMessageTokens()`, and `eventsToMessages()` lacked guards against non-object parts, non-array `parts`, and non-string `text`/`name`/`dataBase64`.
4. `src/valdevra/ai/agents/llmAgent.ts` — `response.message.parts.filter(...)` assumed an array of non-null objects when extracting tool calls.
5. `src/valdevra/aiServerRuntime.ts` — `extractTextParts()` and `last?.parts.find(...)` lacked `Array.isArray` and non-null object guards.

## Decision

- Normalize `parts` with `Array.isArray(...)` and skip null/primitive entries in all seven modules before iterating or calling array methods.
- Require `typeof ... === 'string'` on `text`, `mimeType`, `dataBase64`, `fileUri`, and `name` fields before length checks, `.trim()`, `.startsWith()`, or payload emission.
- Keep `ADR-314` entirely outside `@valdevra/core` and `@valdevra/valdevra` browser runtime bundles to preserve existing gz9 budget headroom.

## Verification

- Added 3 regression tests across `packages/ai-core/src/ai-core.test.ts`, `packages/ai-models/src/ai-models.test.ts`, and `packages/ai-agents/src/ai-agents.test.ts` (workspace tests: `516` → `519`, ADRs: `304` → `305`, Markdown docs: `374` → `375`).
- Verified via `test`, `typecheck:strict`, `docs:check`, `workflows:check`, `test:workspaces`, `test:compatibility`, `pack:check`, `build`, `test:production-server`, headless Chromium check, `compile_applet`, and `lint_applet`.
