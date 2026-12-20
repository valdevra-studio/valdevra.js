# ADR-079: Signals Cleanup Safety & Store/Cache Stale-Flight Epoch Fencing

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/signals.ts`, `src/valdevra/store.ts`, `packages/core/src/core.test.ts`

## Context

An audit of `src/valdevra/signals.ts` and `src/valdevra/store.ts` identified resource-leak and stale-write concurrency defects:

1. In `signals.ts`, `effectScope.stop()` invoked child scope stops and registered cleanups without `try/catch`, allowing one throwing cleanup to skip remaining cleanups and leave `scope.children`, `scope.cleanups`, and `scope.effects` populated. Similarly, `watch()` and `watchEffect()` disposers called `userCleanup()` before `stop()` without `try/finally`, leaking the underlying effect if a user cleanup threw, and `watchEffect()`'s disposer was not idempotent.
2. In `store.ts`, `createStore().reset()` called `storage.removeItem()` outside `try/catch`, `createScopedStateManager().set()` accepted unsafe prototype keys, `createCacheRegistry().closeAll()` aborted closing remaining caches on the first throw, and cache primitives (`createQueryClient`, `createTagCache`, `createDistributedCache`, `createTieredCache`, `createRequestCache`) allowed stale in-flight fetches to overwrite newer manual `set()` writes or repopulate entries after `invalidate()` / `invalidateTag()` / `invalidateNamespace()` / `delete()` / `clear()`.

## Decision

1. **Fail-safe reactive cleanup (`src/valdevra/signals.ts`)**:
   - Wrap each child `stop()` and cleanup callback inside `effectScope.stop()` in `try/catch`, always clear `children`, `cleanups`, and `effects`, and rethrow the first error.
   - Wrap user cleanup invocation in `try/finally` inside both `watch()` and `watchEffect()` disposers so the underlying `effect` is always stopped, and guard `watchEffect()` disposal with `if (stopped) return;`.
2. **Store & cache concurrency hardening (`src/valdevra/store.ts`)**:
   - Wrap `storage.removeItem()` inside `createStore().reset()` in `try/catch`.
   - Ignore `UNSAFE_STORE_KEYS` in `createScopedStateManager().set()`.
   - Split internal cache writers (`writeEntry`, `writeEnvelope`, `writeBoth`, `writeInternal`) from public `set()` methods and add epoch fencing across `createQueryClient`, `createTagCache`, `createDistributedCache`, `createTieredCache`, and `createRequestCache` so stale in-flight promises never overwrite manual writes or repopulate invalidated/deleted/cleared entries; clear `keyEpochs`/`nsEpochs` on `clear()`.
   - Make `createCacheRegistry().closeAll()` continue closing remaining caches if one throws, rethrowing the first error after all caches are visited.

## Verification

- Added `Phase 83` regression tests in `packages/core/src/core.test.ts`.
- Verified via workspace tests, compatibility & bundle-budget checks, npm pack checks, documentation checks, production server smoke test, compilation, and linting.
