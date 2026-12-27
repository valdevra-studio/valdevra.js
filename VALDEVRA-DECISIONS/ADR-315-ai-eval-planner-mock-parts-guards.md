# ADR-315: Malformed AI Message Parts Guards in Evals, Observability, Replay, Planner & Mock Model Stream

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `@valdevra/ai-core`, `@valdevra/ai-agents`, `@valdevra/ai-evals`

## Context

Completing the repository-wide `.parts` defensive sweep started in `ADR-313` and `ADR-314`, the last five unguarded `for (const ... of *.parts)` / `.parts.filter(...)` sites resided in:

1. `src/valdevra/ai/evals/replay.ts` — `createReplayModelAdapter().generateStream()` iterated `res.message.parts` and accessed `part.text.length` without guarding non-array `parts`, null/primitive entries, or non-string `text`.
2. `src/valdevra/ai/evals/observability.ts` — `inspectAgentEvents()` called `ev.content?.parts.filter(...)` and iterated `ev.content.parts` without guarding non-array `parts`, non-object entries, or non-string tool names.
3. `src/valdevra/ai/evals/eval.ts` — `extractObservedToolTrajectory()` iterated `ev.content.parts` directly without `Array.isArray`, non-object entry, or string `name` guards.
4. `src/valdevra/ai/agents/planner.ts` — `createPlanReActPlanner().processResponse()` iterated `response.message.parts` and passed `part.text` to `splitReActBlocks()` without guarding non-array `parts`, null entries, or non-string `text`.
5. `src/valdevra/ai/models.ts` — `createMockModel().generateStream()` iterated `res.message.parts` and accessed `part.text.length` without guarding non-array `parts`, null entries, or non-string `text`.

## Decision

- Normalize `parts` with `Array.isArray(...)`, skip null/primitive entries, and require `typeof === 'string'` for `text` and `name` fields in all five modules.
- Keep all edits strictly outside `@valdevra/core` and `@valdevra/valdevra` browser runtime bundles (zero core bundle impact).

## Verification

- Added 3 regression tests across `packages/ai-evals/src/ai-evals.test.ts`, `packages/ai-agents/src/ai-agents.test.ts`, and `packages/ai-core/src/ai-core.test.ts` (workspace tests: `519` → `522`, ADRs: `305` → `306`, Markdown docs: `375` → `376`).
- Verified via `test`, `typecheck:strict`, `docs:check`, `workflows:check`, `test:workspaces`, `test:compatibility`, `pack:check`, `build`, `test:production-server`, strict CLI audits, headless Chromium check, `compile_applet`, and `lint_applet`.
