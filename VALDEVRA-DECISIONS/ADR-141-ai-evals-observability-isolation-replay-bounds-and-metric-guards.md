# ADR-141: Concurrent AI Observability Span Isolation, Replay Stream Bounds, and Eval Metric Guards

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 139

## Context
Targeted audits of `src/valdevra/ai/evals/{observability,replay,eval}.ts` uncovered concrete concurrency, cancellation, and numeric/prototype-safety defects:
1. **Cross-invocation span corruption in observability (`ai/evals/observability.ts`)**: `activeToolSpans` was keyed solely by `callId` without tracking `invocationId`. When invocation A failed in `onError()`, it closed and deleted every active tool span across all concurrent invocations (including invocation B) with invocation A's error message. `onRunEnd()` also left orphaned `activeModelSpans` or `activeToolSpans` entries if a run ended without firing `afterModel()`/`afterTool()`.
2. **Replay `streamChunkSize: NaN` and mid-stream cancellation (`ai/evals/replay.ts`)**: `Math.max(1, options.streamChunkSize ?? 16)` propagated `NaN` into the chunking loop (`part.text.slice(0, NaN)` yielded an empty string), and `generateStream()` did not check `request.signal?.aborted` between emitted chunks.
3. **Evaluation metric `NaN` poisoning and unsafe metric keys (`ai/evals/eval.ts`)**: `runAgentEvaluation()` summed raw `sc.score` values without checking `Number.isFinite()`, allowing a single `NaN` score to poison both `metricAverages[metric]` and `averageScore`, and wrote metric keys directly onto `metricAverages` without filtering `UNSAFE_EVAL_KEYS`.

## Decision
1. Stored `invocationId` on `activeToolSpans` entries and scoped cleanup in both `onError()` and `onRunEnd()` to entries matching `ctx.invocationId`, while closing any lingering `activeModelSpans` entry in `onRunEnd()`.
2. Normalized `options.streamChunkSize` with `typeof === 'number' && Number.isFinite(...)` (clamped to `>= 1`, fallback `16`) and checked `request.signal?.aborted` before yielding each replay text chunk.
3. Clamped non-finite `sc.score` values to `0` before accumulating `scores` and `metricTotals`, skipped `UNSAFE_EVAL_KEYS` (`__proto__`, `constructor`, `prototype`), and populated `metricAverages` via `Object.defineProperty()`.

## Consequences
- Concurrent agent runs sharing a `createAiObservabilityPlugin()` instance isolate failures and clean up orphaned spans cleanly without corrupting sibling traces.
- `createReplayModelAdapter()` produces valid deterministic chunks even on non-finite `streamChunkSize` inputs and cancels promptly mid-stream.
- `runAgentEvaluation()` keeps aggregate scores finite and cannot mutate `metricAverages` via unsafe metric identifiers.
