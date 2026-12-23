# ADR-164: Store Tiered SWR Backfill, Version Coercion & Data Refetch/Tag/Runner Reset Fencing

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/store.ts`, `src/valdevra/data.ts`, `packages/core/src/core.test.ts`

## Context

Following `ADR-163`, an audit of the caching (`store.ts`) and data/action (`data.ts`) subsystems surfaced edge cases in tiered stale L2 backfill, distributed cache version counter coercion, epoch-fenced revalidation metrics, stale query rejection handling, tag normalization, loader 413 error reporting, and `ActionRunner` reset fencing.

## Decision

1. **Store & Caching (`src/valdevra/store.ts`)**
   - Skip L1 backfill in `createTieredCache().get()` when `res2.stale` is `true` so stale L2 entries are never promoted into L1 as fresh.
   - Extract `toVersionNum()` inside `createDistributedCache()` and reuse it in `readVersionNumbers()`, `invalidateTag()`, and `invalidateNamespace()` so corrupt non-numeric version records reset cleanly to `0`.
   - Gate `revalidations += 1` inside `createTagCache().getOrSet()` and `createDistributedCache().getOrSet()` behind `fence.ok(...)` so discarded stale background refreshes are not counted.

2. **Data & Actions (`src/valdevra/data.ts`)**
   - Check `isFreshEpoch(cacheKey, startClearEpoch, startKeyEpoch)` inside the `catch` branch of `createDataClient().query().refetch()` so stale rejections cannot overwrite fresh data after `mutate()`, `setQueryData()`, or `clear()`.
   - Trim tags in `createDataClient().setQueryData()` before deduplication and indexing to match `executeLoaderNetwork()` and `invalidateTag()`.
   - Return `err.message` instead of `'Invalid JSON loader input'` when `createDataLoaderHandler()` catches a `ValdevraDataError` (such as HTTP `413` `PAYLOAD_TOO_LARGE`).
   - Track `resetEpoch` in `createActionClient().createRunner()` so calling `reset()` prevents in-flight `run()` resolutions or rejections from overwriting the freshly reset runner state.

## Verification

- Added Phase 157 (`ADR-164`) regression test in `packages/core/src/core.test.ts`.
- Verified via `core.test.ts`, workspace tests, compatibility bundle budgets, strict typecheck, docs check, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
