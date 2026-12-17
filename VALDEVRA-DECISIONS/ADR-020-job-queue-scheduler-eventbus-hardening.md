# ADR-020: Background Job Queue Timeouts, Idempotency, EventBus Error Isolation & Scheduler Control

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-002`, `TDR-022`, `src/valdevra/jobs.ts`, `src/valdevra/runtime.ts`, `packages/server/src/index.ts`, `packages/types/src/index.ts`

## 1. Context

`src/valdevra/jobs.ts` previously lacked production resilience safeguards across all three async primitives:
- `createEventBus()` aborted delivery on the first listener failure, lacked per-event clearing, and did not snapshot `onAny` listeners.
- `createJobQueue()` had no per-job timeout or `AbortSignal` cancellation, no `dedupeKey` idempotency for active/queued jobs, no `cancelJob()` or `purge()` controls, unbounded terminal job retention, and a race window when overlapping `processReady()` ticks executed concurrently.
- `createScheduler()` allowed invalid cron steps (`*/0`) to silently clamp, stopped an entire `tick()` if a single task threw an error, and lacked `unschedule()`, `pause()`, `resume()`, and `runNow()`.

## 2. Decision

1. **Error-Isolated `EventBus` (`createEventBus`)**:
   - Snapshot `anyListeners` during emission and add `emitSettled()` returning `{ invoked, fulfilled, rejected, errors }` so failing subscribers do not block downstream listeners.
   - Extend `clear(event?)` to clear a single event channel or the entire bus.
2. **Hardened `JobQueue` (`createJobQueue`)**:
   - Add `defaultTimeoutMs` / per-job `timeoutMs` raced against `AbortController` (`{ signal }` passed as optional 3rd handler context argument) with guaranteed timer cleanup in `finally`.
   - Add idempotent `dedupeKey` indexing so duplicate active/queued/retrying enqueues return the existing job and automatically free the key once settled or purged.
   - Add `cancelJob(id, reason?)` (supporting queued, retrying, and active in-flight workers with `'cancelled'` status that skips retries), `maxRetainedJobs` bounded auto-pruning of oldest terminal jobs, `retentionMs`, explicit `purge()`, `stop({ abortActive })`, and synchronous atomic job claiming (`claimReadyBatch`) respecting global `concurrency`.
3. **Resilient `Scheduler` (`createScheduler`)**:
   - Validate 5-field cron syntax strictly via `validateCronFieldSyntax()` on `schedule()` and `matchesCronExpression()`.
   - Add `unschedule(name)`, `pause(name)`, `resume(name)`, and `runNow(name, now?)`, isolate per-task exceptions inside `executeTask()` (`lastStatus`, `lastError`, `onError`), and continue remaining scheduled tasks during `tick()`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | `0` external dependencies; built strictly on standard `AbortController`, `Map`, and `setTimeout` timers across Edge, Node, and Browser runtimes. |
| **Independent** | Full background queue, deduplication, cancellation, event bus, and cron scheduling with zero Redis/BullMQ dependencies required for core/single-node workloads. |
| **Compatible** | Preserves existing 1-arg/2-arg `register()` handlers, `emit()`, `processReady()`, `drain()`, and `schedule()` call sites cleanly. |
| **Professional** | Complete job lifecycle telemetry (`queued`/`active`/`retrying`/`completed`/`failed`/`cancelled`, `activeWorkers`, `onJobSettled`), `emitSettled()`, and pause/resume/runNow scheduler ops. |
| **Performance** | O(1) `dedupeIndex` lookups, synchronous concurrency-capped claiming, and bounded terminal retention keep memory flat under high throughput. |
| **Secure** | Strict cron parser rejects malformed steps/ranges immediately; per-task error isolation prevents cascading DoS across scheduled jobs; bounded job history prevents OOM exhaustion. |
| **Fast** | Zero-overhead promise racing and atomic batch claiming without polling churn. |
| **Stability** | Hung workers terminate via `AbortSignal` timeouts with cleared timers; concurrent `processReady()` calls never double-execute claimed jobs. |
