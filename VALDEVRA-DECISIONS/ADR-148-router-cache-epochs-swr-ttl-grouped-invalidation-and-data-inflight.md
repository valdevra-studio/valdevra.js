# ADR-148: Router Cache Epoch Fencing, SWR TTL Preservation, Grouped Invalidation, Multi-Value History URLs & Data SWR Inflight Error Propagation

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/router.ts`, `src/valdevra/data.ts`, `packages/core/src/core.test.ts`

## Context
Auditing the Valdevra router and reactive data client identified several correctness and cache-consistency edge cases:
1. **`isSafeRedirectTarget()` & `createActionHandler()` CSRF origin checks** compared raw `allowedOrigins` strings against normalized `URL.origin`, causing trailing-slash or mixed-case origin allowlist entries to fail silently (parity with `ADR-147`).
2. **`createRouter().prefetch()` and `navigate()` miss paths** did not fence in-flight cache writes with cache epochs, and `clearAllCache()` only bumped epochs for keys already present in `prefetchCache`, allowing invalidated in-flight loads to repopulate stale entries.
3. **`createRouter().navigate()` SWR background refresh** used `cachePolicy.ttlMs`/`swrMs` verbatim, expiring entries immediately when populated via `prefetch(path, { ttlMs, staleWhileRevalidateMs })` without a route-level `cache` policy.
4. **`createRouter().invalidateRoute()`** compared `entry.matched.route.path` (route-group-stripped `publicPath`) against `named.fullPattern` (which still contained route groups like `(app)`).
5. **`bindBrowserRouter()` `onAfterNavigate`** serialized flattened `state.query` instead of `state.searchParams`, dropping multi-value query parameters in browser history URLs.
6. **`createDataClient().fetchLoader()` SWR background revalidation** stored a `.catch(() => {})`-swallowed promise in `inflight`, causing concurrent deduped callers to receive `{ data: undefined, source: 'deduped' }` instead of observing the rejection.
7. **`createDataClient().hydrate()`** did not call `fenceKey(rec.key)` before writing hydrated records, allowing stale in-flight fetches to overwrite hydrated SSR state.

## Decision
1. **Normalize origin allowlists**: Normalize `allowedOrigins` via `o.trim().replace(/\/+$/, '').toLowerCase()` and compare lowercased origins in `isSafeRedirectTarget()`, `isSameOriginUrl()`, and `createActionHandler()`.
2. **Add `globalCacheEpoch` & fence `prefetch()` / `navigate()`**: Increment `globalCacheEpoch` in `clearAllCache()` and verify both per-key and global epochs before committing `setCacheEntry()` in `prefetch()` and `navigate()`.
3. **Preserve SWR TTL/SWR durations**: In `navigate()` SWR refresh, fall back to the prior entry's `expiresAt - storedAt` and `staleUntil - expiresAt` when the route's own `cachePolicy` specifies `0`.
4. **Normalize grouped route patterns in `invalidateRoute()`**: Compare `entry.matched.route.path` against `compilePattern(named.fullPattern).publicPath`.
5. **Preserve multi-value query params in `bindBrowserRouter()`**: Serialize `state.searchParams ?? state.query` when constructing history URLs.
6. **Keep raw rejecting promises in `data.ts` `inflight`**: Store the unswallowed promise in `inflight` and attach rejection handling only to the detached `bgTask` tracked in `bgRevalidations`.
7. **Fence `hydrate()` writes**: Call `fenceKey(rec.key)` before `writeRecord()` in `createDataClient().hydrate()`.
8. **Deduplicate `router.ts` property descriptors**: Extract shared `setRouterProp()` helper replacing duplicated `Object.defineProperty` descriptor blocks to preserve `@valdevra/core` browser bundle headroom.

## Verification
- Added `Phase 143 (ADR-148)` regression test in `packages/core/src/core.test.ts`.
- Verified via `compile_applet`, `lint_applet` (`tsc --noEmit`), and full 12-gate `npm run release:dry-run`.
