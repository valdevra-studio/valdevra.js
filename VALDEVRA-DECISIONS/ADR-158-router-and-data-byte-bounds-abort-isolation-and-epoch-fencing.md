# ADR-158: Router & Data Byte Bounds, Abort Isolation, Epoch Fencing & Action Runner Concurrency

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: `core.test.ts` Phase 152 (`ADR-158`)
- **Files**: `src/valdevra/router.ts`, `src/valdevra/data.ts`, `packages/core/src/core.test.ts`

## Context
A full audit of `src/valdevra/router.ts` and `src/valdevra/data.ts` uncovered several concrete correctness, security, and resource-management bugs:
1. **Router (`src/valdevra/router.ts`)**:
   - `composeRenderedHtml()` read `loaderDataByRoute[key]` directly without an own-property check, allowing a layout named after an `Object.prototype` property (e.g. `toString`) without a loader to receive `Object.prototype.toString` instead of `undefined`.
   - `prefetch()` reused a pre-`await` `nowMs` timestamp for `storedAt`/`expiresAt`/`staleUntil`, causing slow prefetches to store shortened or already-expired cache entries (diverging from `navigate()`, which re-reads `getNow()` post-load).
   - `executeAction()` returned `mwDecision.redirect` and guard `decision.redirect` directly without `assertSafeRedirect()`, exposing direct callers of `router.executeAction()` to unsafe redirect targets.
   - Declarative `matched.route.redirectTo` checks did not short-circuit immediate self-redirects (`target === cleanRaw`) on the first hop.
   - `readLimitedActionBytes()` did not release its `ReadableStreamDefaultReader` lock in a `finally` block.
2. **Data (`src/valdevra/data.ts`)**:
   - `streamDeferredData().collectChunks()` and `consumeDeferredStream()` enforced `maxBufferBytes` using UTF-16 `.length` instead of UTF-8 byte length (allowing 3-byte CJK/4-byte emoji streams to exceed the declared byte cap by 2×–3×), and did not release reader locks in `finally`.
   - `createDataClient().fetchLoader()` shared abort-scoped `inflight` promises across unrelated callers, allowing one caller's `AbortSignal` to reject a concurrent non-aborted caller waiting on the same cache key.
   - `createDataClient().query().refetch()` did not check cache key/clear epochs before committing resolved network data to the query handle's signals, allowing stale refetches to overwrite newer external `setQueryData()` / `optimisticUpdate()` / `invalidateKey()` / `clear()` updates.
   - `readLimitedText()` did not release its stream reader lock in `finally`, and `createActionHandler()`'s multipart loop counted UTF-16 `.length` instead of UTF-8 byte length against `maxBodyBytes`.
   - `createActionClient().createRunner()` stored only a single `activeAbort` controller (so `abort()`/`reset()` missed earlier concurrent runs) and transitioned `status` to `'success'`/`'error'` while `pendingCount > 0`.

## Decision
1. In `src/valdevra/router.ts`, guard `loaderDataByRoute[key]` with `Object.prototype.hasOwnProperty.call`, re-read `getNow()` after `await runDedupedLoaders()` in `prefetch()`, short-circuit `target === cleanRaw` self-redirects, validate middleware/guard redirect targets via `assertSafeRedirect()` inside `executeAction()`, and wrap `readLimitedActionBytes()`'s reader loop in `try/finally` with `reader.releaseLock()`.
2. In `src/valdevra/data.ts`, track exact UTF-8 byte counts (`value.byteLength` minus encoded consumed lines, reset to `0` when empty) and release reader locks in `finally` across `collectChunks()`, `consumeDeferredStream()`, and `readLimitedText()`; count multipart keys and string values in UTF-8 bytes; isolate abort-scoped `fetchLoader()` calls from the shared `inflight` map; fence `query().refetch()` commits with `isFreshEpoch()`; and track all concurrent `AbortController` instances in a `Set` inside `createRunner()` while keeping `status` `'pending'` until `nextPending === 0`.

## Verification
- Added `Phase 152 (ADR-158)` regression tests in `packages/core/src/core.test.ts` covering all 9 fixes.
- Verified with `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run pack:check`, `compile_applet`, `lint_applet`, and `npm run test:production-server`.
