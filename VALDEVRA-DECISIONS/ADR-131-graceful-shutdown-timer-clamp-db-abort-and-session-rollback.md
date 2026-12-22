# ADR-131: Graceful Shutdown Timer Clamp, Pre-Aborted DB Probe Guard & Session Rollback

## Status
Accepted

## Context
Auditing timer bounds, abort handling, and session mutation atomicity surfaced three concrete bugs:
1. `attachGracefulShutdown()` in `src/valdevra/edgeHttp.ts` passed `normalizePositiveEdgeInt(options.timeoutMs, 5000)` directly to `setTimeout()` without clamping to the 32-bit signed integer maximum (`2_147_483_647` ms), so oversized timeout values overflowed to `1ms` and invoked `closeAllConnections()` prematurely during shutdown.
2. `checkDatabaseHealth()` in `src/valdevra/repository.ts` raced `runProbe()` against `timeoutPromise` without checking `options.signal?.aborted` before calling `queryPrimary()` / `target.query()`, so pre-aborted probes still issued a database query.
3. In `src/valdevra/ai/agents/session.ts`:
   - `createSession()` inserted the session into `sessions` before calling `applyStateDelta()`, leaving an orphaned session and partial session-scoped state if `initialState` contained an uncloneable value.
   - `appendEvent()` promoted the session in the LRU `Map` before calling `structuredClone(input.event)`, mutating eviction order on clone errors.

## Decision
1. **32-bit timer clamp**: Clamped `attachGracefulShutdown()`'s `timeoutMs` with `Math.min(2_147_483_647, normalizePositiveEdgeInt(options.timeoutMs, 5000))`.
2. **Pre-aborted DB probe short-circuit**: Checked `if (options.signal?.aborted)` at the start of `runProbe()` inside `checkDatabaseHealth()` before invoking the driver adapter.
3. **Atomic session creation & LRU ordering**: Wrapped `applyStateDelta()` in `createSession()` with `try/catch` rollback deleting the session record and clearing its `session` scope state on error; moved `structuredClone(input.event)` before LRU promotion in `appendEvent()`.

## Consequences
- Oversized shutdown timeouts no longer immediately sever active connections via 32-bit timer overflow.
- Already-aborted database health checks return `unhealthy` immediately without hitting the database.
- Failed `createSession()` and `appendEvent()` calls leave zero orphaned session records, partial state entries, or corrupted LRU ordering.

## Verification
- Added `ADR-131` regression tests in `packages/server/src/server.test.ts` and `packages/ai-agents/src/ai-agents.test.ts`.
- Verified with `test:workspaces`, `test:compatibility`, `docs:check`, `workflows:check`, CLI `lint`/`audit --strict`/`doctor`, `pack:check`, `compile_applet`, and `lint_applet`.
