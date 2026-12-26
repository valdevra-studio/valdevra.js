# ADR-260: Remaining Timer Constant Deduplication and Graceful Shutdown Synchronous Throw Safety

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/{storage,edgeHttp,viewProComponents,viewComponents,adapters}.ts`, `packages/server/src/server.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Completing the timer-clamp deduplication pass begun in `ADR-258` and `ADR-259`, five additional modules still held inline `2_147_483_647` literals or local `MAX_TIMER_MS` constants (`storage.ts`, `edgeHttp.ts`, `viewProComponents.ts`, `viewComponents.ts`, `adapters.ts`). Auditing their timer cleanup paths also surfaced a concrete shutdown leak:

1. **Dangling drain timer on synchronous `server.close()` throw (`src/valdevra/edgeHttp.ts`)**: In `attachGracefulShutdown()`, calling `server.close(() => done())` outside `try/catch` caused synchronous errors (e.g. `ERR_SERVER_NOT_RUNNING`) to reject `shutdown()` while leaving the `timeoutMs` drain `setTimeout` running.

## Decision

1. **Guard synchronous `server.close()` failure (`edgeHttp.ts`)**: Wrapped `server.close(() => done())` in `try/catch`, invoking `done()` on synchronous throw so the drain timer clears immediately and `shutdown()` resolves cleanly.
2. **Exact-semantics shared `MAX_SAFE_TIMER_MS` / `sanitizeSafeTimeoutMs()` reuse**:
   - `src/valdevra/viewProComponents.ts` (`CopyButton.resetMs`) → `sanitizeSafeTimeoutMs(props.resetMs, 1800, 0)`.
   - `src/valdevra/storage.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/viewComponents.ts`, and `src/valdevra/adapters.ts` → `MAX_SAFE_TIMER_MS` from `src/valdevra/runtimeInternals.ts` (preserving exact sub-minimum fallback behavior in `normalizePositive*Int`/`clampTimerMs`, sub-second TTLs in `createMemoryCacheAdapter`, and `Math.ceil` `EX` TTLs in `adaptRedisLikeCache`).
3. **Regression test**: Added `ADR-260` test in `packages/server/src/server.test.ts` verifying `attachGracefulShutdown` clears the created drain timer and resolves immediately when `server.close()` throws synchronously.

## Consequences

- `attachGracefulShutdown()` never leaks a drain timer when given an already-closed or never-started server.
- Zero inline `2_147_483_647` literals remain in `storage.ts`, `edgeHttp.ts`, `viewProComponents.ts`, `viewComponents.ts`, or `adapters.ts`.
- Workspace tests advance from `423` to **`424`** (`398` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `250` to **`251`** (`snap-0002-adr-260`, `321` verified Markdown files). External/manual gates remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
