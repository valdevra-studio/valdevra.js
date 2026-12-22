# ADR-118: Data Client Epoch Fencing, Idle Optimistic Rollback, Wire `$Map` Validation, and Loader Wire POST Parity

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/data.ts`, `packages/core/src/core.test.ts`

## Context

Following `ADR-117`, a deep concurrency and protocol audit of `src/valdevra/data.ts` uncovered five production-impacting edge cases:

1. **Stale-flight cache poisoning & `force` dedupe bypass**: `createDataClient()` lacked invalidation epoch fencing. When `invalidateKey()`, `invalidateTag()`, `setQueryData()`, or `clear()` ran while a fetch or SWR background revalidation was in flight, the older flight still called `writeRecord()` and `notifyHandles()` on completion. Additionally, `fetchLoader(..., { force: true })` still joined existing `inflight` promises, preventing forced invalidations from starting fresh requests.
2. **Optimistic rollback false-success state**: Calling `optimisticUpdate().rollback()` on a cache key with no prior record called `setFromCache(undefined, false, now())`, leaving active query handles in `status: 'success'` with `data: undefined` and a fabricated `updatedAt` timestamp instead of resetting to `'idle'`.
3. **Mutation race on active queries**: `query().mutate()` did not abort an in-flight refetch before applying the manual update.
4. **Malformed wire `$Map` crash**: `deserializeWireData()` destructured `$Map` entries directly, throwing a raw `TypeError` instead of a typed `ValdevraDataError('WIRE_DECODE_ERROR', ..., 400)` on malformed non-pair entries.
5. **Handler parity & prototype safety**: `createDataLoaderHandler()` did not decode `application/vnd.valdevra.wire+json` POST payloads (or auto-decoded `$vwf: 1` envelopes) like `createActionHandler()`, and `createActionHandler()` checked `'__valdevra_csrf' in rawInput` instead of own-property lookup.

## Decision

1. Added **`clearEpoch` / `keyEpochs` fencing** and a shared **`fenceKey(key)`** helper inside `createDataClient()`:
   - `executeLoaderNetwork()` only persists and broadcasts results when both epochs still match.
   - `fetchLoader()` skips `inflight` dedupe when `opts.force` is true and only deletes `inflight.get(cacheKey)` in `.finally()` when the entry still references the completing promise.
   - `setQueryData()`, `optimisticUpdate().rollback()`, `invalidateKey()`, and `invalidateTag()` invoke `fenceKey(key)`; `clear()` bumps `clearEpoch` and clears `keyEpochs`/`inflight`.
   - `query().mutate()` aborts any active refetch prior to `setQueryData()`.
2. Extended **`notifyHandles()` / `setFromCache()`** with an optional `status: DataQueryStatus = 'success'` parameter and wrapped updates in `batch()`. On rollback with no previous record, `rollback()` now calls `notifyHandles(key, undefined, false, null, 'idle')`.
3. Validated `$Map` entries in **`deserializeWireData()`** (`!Array.isArray(pair) || pair.length !== 2` -> `WIRE_DECODE_ERROR`, HTTP `400`).
4. Extracted shared **`decodeBodyPayload()`** and **`jsonResponse()`** helpers across `createActionHandler()` and `createDataLoaderHandler()`, and reused **`defineSafeProp()`** for header/query/form property writes.
5. Switched `createActionHandler()` CSRF body lookup to **`Object.prototype.hasOwnProperty.call(rawInput, '__valdevra_csrf')`**.

## Bundle Impact

Measured with esbuild against existing budgets (`scripts/test-compatibility.mjs`):

- `@valdevra/core`: `469,878 B / 471,040 B` (`-1,162 B` headroom; net `-872 B` smaller than `ADR-117`), gzip `151,133 B`
- `@valdevra/core/data`: `45,730 B / 92,160 B` (`-46,430 B` headroom; net `-967 B` smaller than `ADR-117`), gzip `15,355 B`

## Verification

- Covered by `Phase 115 (ADR-118)` in `packages/core/src/core.test.ts` (stale-flight invalidation fencing + `force` bypass, `clear()` fencing, `query.mutate()` race cancellation, empty-key optimistic rollback to `'idle'`, malformed `$Map` `WIRE_DECODE_ERROR`, and `createDataLoaderHandler()` wire POST decoding).
