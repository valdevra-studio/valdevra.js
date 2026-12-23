# ADR-171: Jobs Settlement/Cron Isolation & Realtime Client/Hub Lifecycle Guards

- **Date**: 2026-12-23
- **Status**: Accepted & Implemented
- **Scope**: `src/valdevra/jobs.ts`, `src/valdevra/realtime.ts`, `packages/server/src/server.test.ts`

## Context
A production audit of the background job queue/scheduler (`src/valdevra/jobs.ts`) and realtime client/hub (`src/valdevra/realtime.ts`) identified concrete failure modes under observer errors, dead-letter retries, cron expressions, stale WebSockets, and async teardown races:

1. **`jobs.ts`**:
   - `options.onJobSettled` was invoked inside the `try` block of `executeClaimedJob()` after marking jobs `completed` or `cancelled`. A throwing observer reverted completed jobs into `retrying` (re-running side effects) or `failed` (pushing completed jobs into `deadLetters`), and fired `onJobSettled` twice for cancelled jobs; it also threw out of `cancelJob()`.
   - `retryDeadLetter()` blindly overwrote `dedupeIndex` even when a newer non-terminal job already owned that `dedupeKey`, and left stale `job.result` intact.
   - `matchCronField()` silently ignored `/step` on single-value expressions (e.g. `5/15 * * * *`) despite passing syntax validation.
   - `matchesCronExpression()` indexed `CRON_ALIASES` without an own-property guard, crashing with `TypeError` on inherited keys like `constructor` or `toString`, and did not guard invalid `Date` instances after syntax validation.
   - `createScheduler().executeTask()` allowed a throwing `options.onError` callback to escape `tick()` and abort remaining scheduled tasks.

2. **`realtime.ts`**:
   - `createChannelClient.connect()` lacked a stale-socket guard (`if (socket !== nextSocket) return;`) in `onmessage`, allowing detached sockets to dispatch events and mutate `seenEventIds`/`lastPongAt`.
   - Unguarded `socket.send()` / `socket.close()` calls in `ping()`, `onopen`, and `disconnect()` could throw mid-transition and prevent `disconnect()` from clearing `socket` or updating status to `'disconnected'`.
   - `createRealtimeHub` lacked rejection handling on async `scalingAdapter.subscribe()`, lacked a `closed` guard in the subscribe callback and `applyRemoteScalingEnvelope()`, and allowed a throwing `scalingAdapter.close()` to abort socket/SSE cleanup and `rooms.clear()`.
   - `attachConnection()` async auth `.then()`/`.catch()` handlers lacked `if (conn.detached) return;` guards, counting detached connections as `unauthorizedAttempts` and calling `socket.close(4001)`.
   - `checkRoomAuthorization()` did not catch synchronous or async errors from `options.authorizeRoom` (risking unhandled rejections instead of failing closed).
   - `createSseSubscription()` ignored a `false` return from the initial `channel:state` `sse.send()`, leaking dead subscribers and abort listeners.

## Decision
1. Add `notifySettled()` in `createJobQueue()` to isolate `options.onJobSettled` across all 6 settlement sites; clear `job.result` and preserve active `dedupeIndex` owners in `retryDeadLetter()`; support standard `value >= exact && value <= max && (value - exact) % step === 0` single-value cron steps; guard `CRON_ALIASES` with `Object.prototype.hasOwnProperty.call()`; return `false` for invalid `Date` after cron syntax validation; and isolate `options.onError` in `createScheduler()`.
2. Guard `createChannelClient` `onmessage` with `if (socket !== nextSocket) return;` and wrap `ping()`, `onopen`, and `disconnect()` send/close calls in `try/catch`.
3. Harden `createRealtimeHub` with sync/async `scalingAdapter.subscribe()` error isolation, `closed` checks in remote scaling fanout, fail-closed `checkRoomAuthorization()` error handling, `if (conn.detached) return;` guards in async `authenticateConnection` callbacks, cleanup on failed initial SSE send, and `try/catch`-isolated `unsubscribeAdapter()`/`scalingAdapter.close()` in `close()`.

## Verification
- Regression coverage added in `packages/server/src/server.test.ts` (`ADR-171`).
- Verified across package builds, strict typecheck, lint, declaration check, unit/workspace/compatibility tests, packaging, production server smoke test, docs/workflows checks, and CLI strict audits.
