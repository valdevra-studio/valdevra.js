# ADR-258: Suspense Timeout Safety, Stream Cancel Wake-Up, and Timeout Clamp Deduplication

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/view.ts`, `src/valdevra/form.ts`, `src/valdevra/runtime.ts`, `src/valdevra/governance.ts`, `packages/core/src/core.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Live code auditing of the rendering engine and runtime timeout paths uncovered two real `P1` defects plus a bundle-size duplication opportunity:

1. **Uncaught async exception on unwrapped `<Suspense timeoutMs={...}>`**: In `mountSuspenseRegion()` (`src/valdevra/view.ts`), when a Suspense boundary timed out without an enclosing `ErrorBoundary` (so `errSink` was absent or returned `false`), the `setTimeout()` callback executed `throw tErr;` directly, causing an uncaught async exception instead of transitioning to an error fallback.
2. **Dangling timer and abort listeners on `renderViewToStream()` cancellation**: Calling `reader.cancel()` (or failing `controller.enqueue()`) only toggled `cancelled = true; closed = true;` without waking active `Promise.race(racers)` waiters, leaving pending `setTimeout` timers and `AbortSignal` listeners alive until timeout or promise settlement.
3. **Duplicated timer-clamping logic inflating `@valdevra/core`**: Five call sites across `src/valdevra/form.ts`, `src/valdevra/runtime.ts`, and `src/valdevra/governance.ts` duplicated inline `Math.min(2_147_483_647, Math.max(...))` clamping instead of reusing `sanitizeSafeTimeoutMs()` from `src/valdevra/runtimeInternals.ts`, pushing the `@valdevra/core` browser ESM gzip bundle `+54 B` past its `153600 B` budget once the two `view.ts` fixes were added.

## Decision

1. **Accessible timeout alert fallback (`view.ts`)**: Replaced `throw tErr;` inside the `mountSuspenseRegion()` timeout callback with `clearRegion(innerDisposers, currentNodes, tp)` followed by rendering `<div role="alert" data-vwf-suspense-timeout="true">{tErr.message}</div>` when `errSink` does not capture the error. Because `pendingEpoch` is already incremented before rendering the alert, late promise settlement cannot overwrite the timeout UI.
2. **Immediate stream cancellation wake-up (`view.ts`)**: Added `cancelWaiters` and a unified `stopStream()` helper used by both `cancel()` and `enqueueSafe()` error recovery in `renderViewToStream()`, waking every active `Promise.race(racers)` promise immediately so `finally` clears all `setTimeout` handles and `abort` listeners with zero `STREAM_TIMEOUT` noise.
3. **Shared `sanitizeSafeTimeoutMs()` reuse (`form.ts`, `runtime.ts`, `governance.ts`)**: Replaced the five inline `2_147_483_647` timeout clamps with `sanitizeSafeTimeoutMs()` from `src/valdevra/runtimeInternals.ts`, preserving exact bounds and keeping `@valdevra/core` strictly within its `153600 B` gzip budget without raising any budget limit.
4. **Regression tests & analytics drift sync**: Added two regression tests in `packages/core/src/core.test.ts` covering both fixes, and synced `workspaceTestsCount`/`workspaceTestsPassed` from stale `418` to live **`421`** (`395` core/packages + `22` react + `4` unified `@valdevra/valdevra`) and documentation counts in `VALDEVRA-PRO-MATURITY-REPORT.md` (`319` md files, `213` local links, `8` docs tests).

## Consequences

- Unwrapped `<Suspense timeoutMs={...}>` boundaries degrade gracefully to an accessible `role="alert"` node with zero uncaught async exceptions and remain immune to late promise resolution.
- `renderViewToStream()` releases pending boundary timers and `AbortSignal` listeners immediately when cancelled by a consumer or when `enqueue()` fails.
- Browser ESM gzip budgets remain strictly enforced (`@valdevra/core <= 153600 B`).
- Total ADR count advances to `249` (`snap-0002-adr-258`). External/manual gates (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`) remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
