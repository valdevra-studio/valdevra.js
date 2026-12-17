# ADR-015: Concurrency Invalidation Fencing, Realtime Backpressure & Transactional SQL Rollback

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-009`, `TDR-012`, `TDR-015`, `src/valdevra/realtime.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/store.ts`, `src/valdevra/repository.ts`, `src/valdevra/cli.ts`

## 1. Context

Phase 18C production stress auditing surfaced four concurrency, backpressure, and database integrity gaps across core and server subsystems:

1. **Realtime WebSocket Client Queue & Memory Growth (`PERFORMANCE`, `STABILITY`)**: `createChannelClient()` (`src/valdevra/realtime.ts`) queued offline/reconnecting publishes into an unbounded array (`pendingQueue`), ignored `socket.bufferedAmount` backpressure during `flushQueue()`, allowed `seenEventIds` to grow without bound, and sent duplicate `channel:join` frames when `switchRoom()` was invoked while disconnected.
2. **ISR & TagCache In-Flight Invalidation Write-Back Race (`PERFORMANCE`, `STABILITY`)**: Both `createIsrEngine()` (`src/valdevra/staticRender.ts`) and `createTagCache().getOrSet()` (`src/valdevra/store.ts`) deduplicated concurrent misses/revalidations via an `inflight` map—but when `revalidatePath()`, `revalidateTag()`, `invalidateTag()`, `delete()`, or `clear()` ran while an older slow loader was still executing, the older loader wrote stale pre-invalidation output back into cache upon completion.
3. **Transactional SQL Migration Rollback (`STABILITY`, `SECURE`)**: `createMigrationRunner()` (`src/valdevra/repository.ts`) implemented transactional `migrateUpOn(driver)` but lacked a matching `rollbackOn(driver, steps)` executing `sqlDown` + deleting migration version rows inside `driver.transaction(...)`.
4. **CLI Migration Checksum Drift (`SECURE`, `STABILITY`)**: `valdevra migrate status` flagged modified applied SQL files as `[DRIFT]`, yet `valdevra migrate up` ignored already-applied versions with drifted checksums instead of failing closed.

## 2. Decision

1. **Bounded Backpressure & Socket Isolation in `createChannelClient()`**:
   - Enforce `maxPendingQueue` (default `256`, FIFO eviction with `onBackpressureDrop` and `droppedMessages` metric), `maxBufferedAmountBytes` (default `1 MiB`) backpressure pause in `flushQueue()`, bounded `seenEventIds` (`maxSeenEvents`, default `1000`), single-active-socket checks in `connect()`, offline-safe `switchRoom()`, and `getStats()`.
2. **Epoch Fencing Across `createIsrEngine()` & `createTagCache()`**:
   - Maintain invalidation epochs (`invalidationEpoch` per pathname in `staticRender.ts`; `globalEpoch` + `keyEpochs` in `store.ts`). Any invalidation bumps the epoch and clears matching `inflight` handles so older slow flights never write stale data back into cache, while `finally` handlers only remove `inflight` if the handle still matches the current promise.
3. **Transactional `rollbackOn(driver)` & Fail-Closed CLI Drift Guard**:
   - Add `rollbackOn(driver, steps, tableName)` to `createMigrationRunner()` executing `mig.sqlDown` and deleting the version row inside `driver.transaction(...)`. Update `valdevra migrate up` to reject any `[DRIFT]` checksum mismatch before applying new migrations.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external dependencies added; epoch counters and bounded queues add < `2 KB` across gzipped tarballs. |
| **Independent** | Pure WebSocket/browser-portable client & Web Fetch ISR/cache implementations remain runnable across Node.js, Edge, and browser runtimes. |
| **Compatible** | Preserves existing `createChannelClient`, `createIsrEngine`, `createTagCache`, and `createMigrationRunner` call signatures; adds additive `getStats()`, `flushQueue()`, and `rollbackOn()`. |
| **Professional** | Eliminates subtle distributed-cache write-back races, offline queue leaks, and silent migration schema drift. |
| **Performance** | Validated 40-way ISR thundering herd and 30-way `TagCache.getOrSet()` stampede deduplication (`1` origin execution per stampede) alongside epoch-fenced invalidation. |
| **Secure** | Fail-closed SQL migration checksum verification prevents unreviewed schema tampering during `valdevra migrate up`. |
| **Fast** | Backpressure checks prevent WebSocket send-buffer spikes; single-flight coalescing avoids redundant upstream renders under bursts. |
| **Stability** | Covered by Phase 18C stress & end-to-end integration suites across `packages/server/src/server.test.ts` and `packages/cli/src/cli.test.ts` (`24` compatibility tests, `50` + `3` workspace tests, `11` tarball consumer checks). |
