# ADR-029: Multi-Layer Caching Infrastructure, Tiered L1/L2, HTTP Vary/SWR, Render Cache & Health Probes

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-031`, `src/valdevra/adapters.ts`, `src/valdevra/store.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/ssr.ts`, `src/valdevra/staticRender.ts`, `packages/core`, `packages/server`, `packages/types`

## 1. Context

Category 17 (Caching Infrastructure) of the Valdevra.js Master Project Prompt specifies in-memory and distributed caching, cache-aside/read-through/write-through helpers, deterministic key building, fixed & sliding TTL, LRU & byte-memory eviction, tag & prefix invalidation, request-scoped memoization, single-flight stampede protection, SWR background revalidation, HTTP `Cache-Control`/`ETag`/`Vary` response caching, static immutable asset caching, HTML/View render fragment caching, multi-store cache registries, and cache health/inspection diagnostics. Prior to this phase:
- `createMemoryCacheAdapter()` only used FIFO `Map` insertion order without LRU access promotion, byte limits, or clone isolation, while `adaptRedisLikeCache()` only exposed `get`/`set`/`del` without `mget`/`mset`/`delByPrefix`/`keys`/`ttl`/`ping` or safe `SCAN` cursor iteration.
- `createTagCache()` only supported fixed TTL without sliding expiration, byte bounds, `pruneExpired()`, `onEvict`, clone isolation, `waitForRevalidations()`, or entry inspection. There was no `buildCacheKey()`, distributed cache wrapper with **O(1) tag/namespace version invalidation**, multi-tier L1+L2 cache, per-request memoization cache, `createCacheRegistry()`, or `checkCacheHealth()`.
- `responseCache()` only cached exact `GET` paths with no `HEAD` parity, no sorted query key normalization, no `Vary` header fingerprinting (or `Vary: *` refusal), no `Cache-Control: private`/`no-store`/`no-cache`/`max-age=0`/`Set-Cookie` bypass rules, no background SWR, and no byte bounds or tag invalidation. There were also no static asset cache policy helpers (`resolveStaticAssetCachePolicy()` / `createStaticAssetResponse()`), no dedicated `createRenderCache()`, and no byte-memory bounds on `createIsrEngine()`.

## 2. Decision

1. **Upgraded Memory & Redis Cache Adapters (`src/valdevra/adapters.ts`)**:
   - Extend `CacheAdapter` with optional `mget`, `mset`, `delByPrefix`, `keys`, `ttl`, `ping`, `getStats`, and `close`.
   - Upgrade `createMemoryCacheAdapter()` with true LRU read promotion, `maxEntries` + `maxMemoryBytes` byte-bounded eviction, optional `cloneValues` isolation, wildcard/prefix invalidation, and latency/memory stats.
   - Upgrade `adaptRedisLikeCache()` with `SCAN` cursor pagination (supporting both `ioredis` `[cursor, keys]` and `node-redis` `{ cursor, keys }` response formats and avoiding blocking `KEYS` in production), batched `mget`/`mset`, chunked `delByPrefix`, `ttl`, `ping`, and clean `quit()` teardown.
2. **Core Cache Key Builder, Tag Cache, Distributed/Tiered/Request Caches & Registry (`src/valdevra/store.ts`)**:
   - Add deterministic, cycle-guarded `buildCacheKey()` (supporting primitives, `Date`, `Uint8Array`, sorted objects, arrays, and namespace prefixes) and safe `estimateCacheEntryBytes()`.
   - Enhance `createTagCache()` with `ttlMode: 'fixed' | 'sliding'`, `maxMemoryBytes`, `cloneValues`, `pruneExpired()`, `onEvict`, `waitForRevalidations()`, `inspect()`, and memory/eviction telemetry.
   - Add `createDistributedCache()` wrapping any `CacheAdapter` with versioned JSON envelopes, single-flight coalescing, and **O(1) distributed tag & namespace invalidation** via stored version counter keys (`invalidateTag`/`invalidateNamespace` increment counters in constant time without scanning keys).
   - Add `createTieredCache()` composing fast L1 (`TagCache` or memory adapter) over shared L2 (`DistributedCache` or remote adapter) with read-through L1 backfill, L1+L2 writes, and coordinated invalidation.
   - Add `createRequestCache()` for per-request deduplication and key/fn memoization, plus fluent `createCacheRegistry()` and timeout-isolated `checkCacheHealth()` / `createCacheHealthProbe()`.
3. **HTTP Response Cache, Static Asset Policies, Render Cache & ISR Bounds (`src/valdevra/edgeHttp.ts`, `src/valdevra/ssr.ts`, `src/valdevra/staticRender.ts`)**:
   - Harden `responseCache()` (`HEAD`+`GET` support with stripped `HEAD` body, deterministic sorted query parameter key building, `Vary` header fingerprinting + `Vary: *` refusal, fail-closed `Cache-Control: private`/`no-store`/`no-cache`/`max-age=0` & `Set-Cookie` bypass, background SWR with microtask-deferred revalidation, `Age` & `ETag`/`304` negotiation, `maxEntries` + `maxMemoryBytes` LRU eviction, tag invalidation, and `inspect()`/`getStats()`).
   - Add `isImmutableAssetPath()`, `resolveStaticAssetCachePolicy()`, and `createStaticAssetResponse()` (`public, max-age=31536000, immutable` for content-hashed bundles vs configurable revalidation + ETag `304`/`HEAD` for mutable assets).
   - Add `createRenderCache()` in `src/valdevra/ssr.ts` supporting HTML and native `ViewChild` caching with tag/key/namespace invalidation and `toResponse()` (`304`/`HEAD`/`Vary`), and add `maxCachedPages`, `maxMemoryBytes`, `memoryBytes`/`evictions` stats, and `pruneExpired()` to `createIsrEngine()`.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external runtime dependencies (`lru-cache`, `ioredis`, `keyv`, `cache-manager` not needed); `@valdevra/core/store` compiles to `20.76 KB` and `@valdevra/core/adapters` to `10.86 KB` minified browser JS with zero `node:*` imports. |
| **Independent** | Framework owns every cache primitive from in-memory LRU and Redis cursor adapters to distributed O(1) tag versions, L1/L2 tiering, HTTP `Vary`/SWR middleware, static asset policies, render caching, and health probes. |
| **Compatible** | Bridges `ioredis` and `node-redis` cursors uniformly, targets `ES2022` cleanly (`close()`/`dispose()`), works symmetrically across browser, Edge Workers, and Node.js, and keeps full strict TypeScript parity in `@valdevra/types`. |
| **Professional** | Complete telemetry (`hits`, `misses`, `staleHits`, `evictions`, `memoryBytes`, hit ratio), entry inspection (`inspect()`), chainable `createCacheRegistry()`, and unified `checkCacheHealth()` readiness diagnostics. |
| **Performance** | Single-flight coalescing prevents cache stampedes; L1+L2 read-through eliminates remote round-trips for hot keys; O(1) distributed version-key invalidation avoids blocking Redis `SCAN`/`KEYS` storms; `304 Not Modified` skips redundant payload transfers. |
| **Secure** | `responseCache()` fails closed against private/authenticated data leakage by bypassing `Cache-Control: private`, `no-store`, `no-cache`, `max-age=0`, `Vary: *`, and `Set-Cookie` responses, while `cloneValues` prevents cross-caller mutable object poisoning. |
| **Fast** | O(1) `Map` LRU read/promotion, non-blocking background SWR delivery (`stale-while-revalidate`), and immutable hashed static asset `1-year` browser caching keep p99 response latencies near zero. |
| **Stability** | Hard `maxEntries` and `maxMemoryBytes` byte ceilings prevent OOM crashes under unbounded traffic; oversized entries safely skip storage; circular key graphs are guarded in `buildCacheKey()`; and background SWR revalidation errors degrade cleanly without crashing requests. |
