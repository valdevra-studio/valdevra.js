# ADR-031: Isomorphic Data Loading, SafeWire Serialization, Deferred NDJSON Streaming & CSRF-Protected Server Actions

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-033`, `src/valdevra/data.ts`, `src/valdevra/react.tsx`, `packages/core/src/data.ts`, `packages/core/src/index.ts`, `packages/core/package.json`, `packages/server/src/index.ts`, `packages/server/src/adapters.ts`, `packages/react/src/index.tsx`, `packages/types/src/index.ts`, `scripts/build-packages.mjs`, `scripts/verify-pack.mjs`

## 1. Context

Category 11 (Data Loading and Server Actions) required a unified, zero-dependency, isomorphic data-loading and RPC mutation engine shared across client SPAs, Edge Workers, Node SSR servers, and React 18/19 trees:
- Existing data utilities in `store.ts` (`createQueryClient`, `createTagCache`) and route-bound `submitAction` did not provide standalone, framework-wide `defineDataLoader` / `defineAction` primitives with schema validation, request-scoped DI resolution, or out-of-order deferred streaming (`deferData`).
- Standard `JSON.stringify` drops `Date`, `Map`, `Set`, `BigInt`, `RegExp`, `URL`, `URLSearchParams`, explicit `undefined` object fields, cyclic graphs, and shared object references, whereas ad-hoc `eval`/custom deserializers risk prototype pollution (`__proto__`, `constructor`, `prototype`) and DoS allocation attacks.
- Server actions exposed over HTTP needed first-class HMAC-SHA256 CSRF protection, multipart/JSON/urlencoded parsing with body size caps, RBAC authorization gates, origin-checked redirects, tag invalidation metadata, and progressive form integration without bundling server handlers or `node:*` built-ins into browser bundles.

## 2. Decision

1. **Expose Portable Data & Actions Engine as `@valdevra/core/data` (`19` Core Subpaths)**:
   - Implement `src/valdevra/data.ts` strictly on Web Standards (`fetch`, `Request`, `Response`, `ReadableStream`, `AbortController`, `crypto.subtle`, `TextEncoder`/`TextDecoder`) with zero `node:*`, zero React, and zero external runtime imports.
   - Add `'data'` to `CORE_FILES` in `scripts/build-packages.mjs`, expose `./data` in `packages/core/package.json` (`packages/core/src/data.ts`), re-export cleanly via `@valdevra/core`, `@valdevra/server` (root + `./adapters`), `@valdevra/types`, and `/src/valdevra/index.ts`.
2. **SafeWire Indexed-Pool Wire Protocol (`serializeWireData` / `deserializeWireData` / `isSafeWireKey`)**:
   - Encode arbitrary cyclic/shared JS graphs (`Date`, `RegExp`, `Map`, `Set`, `BigInt`, `URL`, `URLSearchParams`, explicit `undefined`, `-0`, `NaN`, `Infinity`, typed arrays) into a flat `$vwf: 1` indexed pool envelope (`WirePayloadEnvelope`), enforcing configurable `maxDepth` and `maxNodes` caps and rejecting `__proto__`, `constructor`, and `prototype` property keys on both serialization and deserialization.
3. **Loaders, Deferred NDJSON Streaming & Reactive SWR `createDataClient()`**:
   - Add `defineDataLoader()`, `loadParallel()`, and `loadSequential()` with `AbortSignal` and scoped DI support (`DataScopeLike = VwfRequestScope | ServiceScope`).
   - Add `deferData()`, `isDeferredData()`, `encodeDeferredNdjsonStream()`, and `consumeDeferredStream()` (`application/x-valdevra-deferred+ndjson`) for critical synchronous payloads paired with out-of-order streaming chunk resolution.
   - Implement `createDataClient()` backed by `@valdevra/core/signals` (`DataQueryHandle`), bounded LRU (`maxEntries`), SWR (`ttlMs`, `swrMs`/`staleWhileRevalidateMs`), in-flight deduplication, `invalidateTag`/`invalidateLoader`/`invalidatePrefix` (auto-refetching mounted handles and purging unmounted entries), `optimisticUpdate` + rollback, `hydrate`/`dehydrate`, and `createDataLoaderHandler()`.
4. **CSRF-Hardened Server Actions & Progressive Form / React Bindings**:
   - Implement `defineAction()`, `createActionCsrfManager()` (Web Crypto HMAC-SHA256 stateless/TTL tokens), `createActionRegistry()` (schema input/output validation, RBAC + `authorize`, request-scoped DI resolution, safe redirect checking, error redaction), `createActionHandler()` (`POST` HTTP dispatch with body limits and multipart support), `createActionClient()` (typed RPC + `createRunner()` lifecycle handles), and `toFormRouterAdapter()`.
   - Add `useDataQuery()` and `useServerAction()` React 18/19 hooks in `src/valdevra/react.tsx` (`@valdevra/react`) using `useSyncExternalStore` with referentially stable snapshot caching (`getServerSnapshot` SSR parity) and automatic handle cleanup on unmount.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external runtime dependencies; `@valdevra/core/data` compiles to **`39.06 KB` (`40,000 B` / `13,410 B` gzip)** minified browser ESM without React or Node built-ins. |
| **Independent** | Replaces external data-fetching and RPC libraries (`@tanstack/react-query`, `trpc`, `superjson`, `devalue`) with an owned isomorphic protocol shared across `@valdevra/core`, `@valdevra/server`, and `@valdevra/react`. |
| **Compatible** | Preserves full backward compatibility with `createQueryClient`, `createRouter`, and `useSignal`; verified against strict `tsc --noEmit`, `NodeNext` `.d.ts`, React 19 SSR/hooks, ESM, CJS `createRequire`, and `pack:check`. |
| **Professional** | Delivers typed query/action runners, SSR hydration/dehydration, out-of-order streaming NDJSON chunks, progressive `<form>` fallback adapters, and complete `@valdevra/types` contracts. |
| **Performance** | In-flight loader deduplication coalesces duplicate fetches; bounded LRU eviction (`maxEntries`) caps memory; critical data streams immediately without waiting for slow deferred promises. |
| **Secure** | Fail-closed SafeWire blocks prototype pollution and node/depth bombs (`maxNodes`/`maxDepth`); server actions enforce HMAC-SHA256 CSRF verification, RBAC permissions, origin-validated redirects, `maxBodyBytes` limits, and error redaction (`exposeErrors`). |
| **Fast** | Cached SWR queries serve immediately while revalidating stale entries in the background; indexed wire pool preserves shared object identities in a single linear pass. |
| **Stability** | Scoped `ServiceScope`/`VwfRequestScope` per-request DI isolates loader/action state across concurrent requests; optimistic updates restore exact prior values on failure; `AbortController` cleans up cancelled fetches deterministically. |
