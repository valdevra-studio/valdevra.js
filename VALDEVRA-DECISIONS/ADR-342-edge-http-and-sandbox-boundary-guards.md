# ADR-342: Edge HTTP and Sandbox Boundary Guards

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/edgeHttp.ts`, `src/valdevra/sandbox.ts`, `packages/server/src/server.test.ts`
- **Browser Core Impact:** `0 B` (neither module is imported or re-exported by `@valdevra/core`)

## Context

Under **Master Engineering Directive V8.0**, a boundary-safety audit of `src/valdevra/edgeHttp.ts` and `src/valdevra/sandbox.ts` identified multiple places where malformed non-string, `null`, or array inputs could bypass header/cookie validation, inject numeric array keys into normalized header/query maps, crash on `.map()` / `.trim()` / `.split()`, or pass invalid options into `createFetchHandler()` / `attachGracefulShutdown()` / `executeValdevraSnippet()`.

## Decisions

1. **`src/valdevra/edgeHttp.ts`**
   - Guard `parseCookies()` with `typeof cookieHeader === 'string'`.
   - In `serializeCookie()`, require string `name`/`value`, guard `options` against `null`/non-object/array, require string `path`/`domain`, require `typeof === 'number'` for `maxAge`, and require `expires instanceof Date`.
   - Guard `cookieCsrfGuard()` `options` and `options.customHeader`.
   - Require non-null plain (non-array) objects inside `normalizeRequestHeaders()` and `responseCache()` `req.query` merging.
   - In `responseCache()`, guard `options`, `varyHeaders`, dynamic `options.tags()` return values (`Array.isArray`), filter/strip control characters (`CONTROL_CHAR_GLOBAL_RE`) from string tags, reject control-char/non-string `cacheControl`, guard `keyFn`/`now`, and guard `invalidate()`/`invalidatePrefix()`/`invalidateTag()` string keys.
   - In `isImmutableAssetPath()`, `resolveStaticAssetCachePolicy()`, and `createStaticAssetResponse()`, guard non-string `assetPath`, non-object/array `options`, non-Date/non-string/control-char `lastModified`, and throw on non-string or control-char `contentType`.
   - Guard `negotiateAccept()`, `negotiateEncoding()`, `negotiateLanguage()`, and `negotiateResponse()` against non-string headers, non-array candidate lists, and non-object/array `options`/`options.headers` (using `safeOptions` consistently).
   - Validate `createFetchHandler(options)` (throwing `TypeError` for null/non-object/array options), filter `endpoints`, guard `pages`/`middlewares`/`compress`, and guard `attachGracefulShutdown()` `options` and `hooks` entries (using `safeOptions` consistently).

2. **`src/valdevra/sandbox.ts`**
   - Check `typeof code !== 'string'` at entry to `executeValdevraSnippet()` and return a structured `{ ok: false, error: 'Snippet code must be a string' }` result before clearing the signal registry or constructing an `AsyncFunction`.

## Consequences

- Edge HTTP middleware, cookie helpers, static asset handlers, negotiation helpers, fetch handlers, graceful shutdown, and the sandbox runner fail closed on malformed inputs without crashing or polluting normalized maps.
- Covered by the `ADR-342` regression test in `packages/server/src/server.test.ts`.
- Total ADRs: `333`. Workspace tests: `565`. Verified Markdown docs: `403`.
