# ADR-030: Typed Routing, Browser History Binding, Route Middleware, SWR Tag Cache & Web Fetch Dispatch

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-032`, `src/valdevra/router.ts`, `packages/core/src/router.ts`, `packages/core/src/index.ts`, `packages/core/package.json`, `packages/server/src/adapters.ts`, `packages/types/src/index.ts`, `scripts/build-packages.mjs`

## 1. Context

Category 8 (Routing and Navigation) — together with client/server route data & optimistic mutation integration (Category 11) — required elevating `src/valdevra/router.ts` from an in-memory pattern matcher into a complete universal isomorphic client/server routing engine:
- `src/valdevra/router.ts` previously lived solely in `@valdevra/server` (`SERVER_FILES` in `scripts/build-packages.mjs`), forcing client/universal code (including `src/valdevra/sandbox.ts`) to lack a real `@valdevra/core/router` subpath export even though `router.ts` uses zero `node:*` built-ins and zero React imports.
- The router lacked browser History API integration (`pushState`, `replaceState`, `popstate`, same-origin link interception, hover/intent prefetching with `navigator.connection.saveData` awareness, bounded per-entry scroll restoration, and `document.title` sync).
- Routes had no typed path builder (`defineTypedRoute` / `ExtractRouteParams<TPath>`), no composable route-level onion `middleware`, no lazy route module hydration retry recovery, no reactive `query` / `transition` phase signals, no tag/SWR route cache invalidation, no optimistic action rollback, no JSON-serializable `RouteManifest`, and no concurrency-safe server `resolveRequest()` + `executeAction()` or Web `Request -> Response` dispatcher (`createRouteRequestHandler()` + `createRemoteRouteClient()`).

## 2. Decision

1. **Move Portable Router into `@valdevra/core/router` (`18` Core Subpaths)**:
   - Move `router.ts` from `SERVER_FILES` to `CORE_FILES` in `scripts/build-packages.mjs`, expose `./router` from `packages/core/package.json` (`packages/core/src/router.ts`), and re-export all router APIs from `@valdevra/core` (`packages/core/src/index.ts`), `@valdevra/server` (`packages/server/src/adapters.ts` + externalized via `@valdevra/core`), and `@valdevra/types`.
2. **Typed Routes, URL/Query Helpers & Route Manifest (`src/valdevra/router.ts`)**:
   - Add `ExtractRouteParams<TPath>` preserving optional (`:opt?`) modifiers and stripping `(group)` route segments, `const TPath` inference in `defineTypedRoute()` with `.pattern` and `.href(params?, query?)`, `resolveRouteHref()`, `parseSearchParams()`, `flattenSearchParams()`, `serializeSearchParams()`, `normalizeBasePath()`, `stripBasePath()`, `withBasePath()`, `isSafeRedirectTarget()`, and `generateRouteManifest()`.
3. **Middleware, Lazy Recovery, Transition Signals, SWR Tag Cache & Optimistic Actions**:
   - Extend `createRouter()` with `basePath`, `current`, `query`, `transition` (`'idle' | 'resolving' | 'middleware' | 'guards' | 'loading' | 'rendering' | 'submitting'`), `findRoute()`, `href()`, `getManifest()`, `setQuery()`, `patchQuery()`.
   - Execute nested `matchedChain` `middleware` in onion order with shared `locals`, `ctx.redirect()`, `ctx.block()`, and strict `isSafeRedirectTarget()` open-redirect prevention (`//evil`, `javascript:`, off-origin URLs).
   - Add retryable `lazy` module hydration, configurable `retry` loader backoff (`maxAttempts`, `delayMs`, `backoffFactor`), in-flight loader deduplication (`dedupeLoaders`), bounded LRU `prefetchCache` (`maxPrefetchEntries`) with tag indexing (`invalidateTag()`, `invalidateRoute()`), background SWR (`waitForBackgroundRevalidations()`), and optimistic `submitAction()` with automatic `onRollback` restoration on action failure plus validated `redirectTo` propagation.
   - Add stateless concurrency-safe `resolveRequest()` and `executeAction()` so overlapping server requests never trigger client `AbortController` cancellations or shared signal/history mutations.
4. **Browser History & Web Fetch Remote Dispatch (`bindBrowserRouter`, `createRouteRequestHandler`, `createRemoteRouteClient`)**:
   - Implement `bindBrowserRouter()` against structural `BrowserWindowLike`/`History`/`Document` interfaces with same-origin click interception (`target="_blank"`, `download`, `rel="external"`, `data-valdevra-reload`, hash-only links, and modifier clicks safely bypassed), `popstate` sync, bounded LRU scroll restoration, intent/hover prefetching (honoring `saveData`), `document.title` updates, and clean `unbind()`.
   - Implement `createRouteRequestHandler()` (`GET`, `HEAD`, `POST`/`PUT`/`PATCH`/`DELETE` with same-origin / `x-requested-with` CSRF verification, JSON/urlencoded/multipart body limits, SSR HTML vs `X-Valdevra-Route-Data: 1` JSON negotiation, `301`/`302`/`303`/`307`/`308` redirects, `400`/`403`/`404`/`405`/`413`/`415`/`500` responses) and `createRemoteRouteClient()` (deduped GET + CSRF action transport).

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external dependencies; `@valdevra/core/router` compiles to **`47.24 KB` (`48,370 B`)** minified browser ESM with zero `node:*` or `react` imports, while `@valdevra/server` externalizes router code via `@valdevra/core` without duplication. |
| **Independent** | Replaces external router libraries (`react-router`, `@tanstack/router`, `wouter`) and URL/query utilities with an owned TypeScript routing core shared identically across client SPA, Edge Workers, and Node SSR. |
| **Compatible** | Preserves 100% backward compatibility with existing `createRouter`, `defineRoute`, `buildHref`, and `compileFileRoutes`, passes strict `tsc --noEmit` across `NodeNext` `.d.ts` + ESM + Node 22 CJS `createRequire` (`pack:check`). |
| **Professional** | Delivers typed route builders, reactive transition phases, route manifests, nested layout middlewares, lazy loading recovery, and SSR + client data transport with unified contracts in `@valdevra/types`. |
| **Performance** | Existing parametric/wildcard `router-match` benchmark holds at **`309,795 ops/sec` (`3.228 µs/op`)**; in-flight loader deduplication and `createRemoteRouteClient` GET coalescing prevent duplicate network/loader work, and hover/intent prefetching warms caches cleanly. |
| **Secure** | Fail-closed `isSafeRedirectTarget()` blocks `//` protocol-relative, `javascript:`, `data:`, CRLF/null-byte, and untrusted cross-origin redirects across middleware, guards, routes, actions, and HTTP dispatch; CSRF origin/`x-requested-with` validation protects mutating route actions alongside `413`/`415` limits. |
| **Fast** | Intent/hover prefetching with SWR route caching delivers instant cached navigations while refreshing stale entries asynchronously via `waitForBackgroundRevalidations()`. |
| **Stability** | Stateless `resolveRequest()` / `executeAction()` eliminate cross-request abort interference under concurrent HTTP load; bounded `maxPrefetchEntries` and `maxScrollEntries` prevent unbounded memory growth; optimistic action failures deterministically roll back `current` state. |
