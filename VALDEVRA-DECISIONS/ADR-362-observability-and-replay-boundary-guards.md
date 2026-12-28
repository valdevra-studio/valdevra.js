# ADR-362: Observability and Replay Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Decision Makers:** Valdevra Core Engineering
- **Scope:** `src/valdevra/ai/evals/observability.ts`, `src/valdevra/ai/evals/replay.ts`, `packages/ai-evals/src/ai-evals.test.ts`

## Context

Under Master Engineering Directive V8.0, continuing the boundary-hardening audit of AI runtime modules outside `@valdevra/core` browser bundles (`0 B` gzip impact), `observability.ts` and `replay.ts` exposed unguarded input and cloning edges:

- `createAiObservabilityPlugin()` accepted non-object `options` and unvalidated `tracer`/`metrics` implementations, trusted `response.usage` fields in `afterModel()`, assumed `tool.name`/`request.messages` were always well-formed, and called `String(error)` directly in `onError()` (which throws `TypeError` on `Symbol` or null-prototype objects).
- `inspectAgentEvents()` iterated `events` without checking `Array.isArray()`, accessed `ev.invocationId` and `ev.actions.approvalRequest` without null/object guards, and did not normalize negative/non-finite token counts.
- `createRecordingPlugin()` did not guard `options` or plugin hook arguments, and called `structuredClone()` directly on live model responses, tool arguments/results, and events (risking `DataCloneError` crashes on functions, symbols, BigInt, or cyclic objects during a live run).
- `createReplayModelAdapter()` and `diffRecordings()` did not guard non-object recordings/options, malformed turn entries, non-array `toolTrajectory`, or non-finite usage/cost fields.

## Decision

1. **Observability (`observability.ts`)**:
   - Reuse `isPlainObject()`, `sanitizeFiniteInt()`, and `sanitizeFiniteNumber()` from `runtimeInternals.ts`.
   - Validate `options` (plain object) and custom `tracer`/`metrics` contracts in `createAiObservabilityPlugin()`.
   - Guard all plugin lifecycle hooks against malformed `ctx`, `request`, `response`, and `tool` arguments; add `formatErrorMessage()` (safe on null-prototype objects and Symbols) and `normalizeUsage()` (non-negative finite tokens/costs).
   - Guard `inspectAgentEvents()` against non-array/non-object entries, `ev.actions?.approvalRequest`, `ev.error`, and malformed usage records; report `eventCount: timeline.length`.
2. **Replay (`replay.ts`)**:
   - Reuse `isPlainObject()`, `sanitizeFiniteInt()`, `sanitizeFiniteNumber()`, and `setSafeOwn()` from `runtimeInternals.ts`.
   - Add cycle-safe `safeClone()` with `cloneFallback()` so `structuredClone()` failures (`DataCloneError`) never crash live recorder hooks while stripping functions/symbols and marking circular refs as `'[Circular]'`.
   - Validate `createRecordingPlugin()` options and guard all recorder hooks; validate `createReplayModelAdapter()` recording/options/turn entries; guard `diffRecordings()` against non-object inputs, non-array/non-string trajectories, non-string `finalText`, and non-finite usage deltas (normalizing `-0` to `0`).

## Verification

- Added `@valdevra/ai-evals ADR-362: observability and replay guard malformed inputs, unstringifiable errors, and non-cloneable payloads` to `packages/ai-evals/src/ai-evals.test.ts` (`589` workspace tests).
- Verified `0 B` impact on `@valdevra/core` browser bundle gzip budgets.
- Synced PRO Analytics snapshots and status docs to `snap-0002-adr-362` (`353` ADRs, `423` Markdown files).
