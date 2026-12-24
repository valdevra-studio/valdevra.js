# ADR-219: Streaming/SSR Control-Char Guards, Store Date/TTL Bounds, Form Cycle Safety & Shared Runtime Internals

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{streaming,ssr,config,store,form,runtimeInternals,security,styles,router,data,i18n,seoA11y,signals,validator,env}.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context
Post-`ADR-218` auditing of streaming, SSR, cache, form, and embedded fetch handlers identified five remaining edge cases:
1. `streaming.ts` `assertSafeHttpHeaderEntry()` only rejected `/[\r\n\0]/` instead of all ASCII control characters, and `renderStreamingSsr()` trimmed `options.lang` without checking `CONTROL_CHAR_RE`.
2. `ssr.ts` `matchesIfNoneMatch()`, `renderSsrDocument()`, and `mountEndpoints()` Bearer auth parsing called `.trim()` before checking `CONTROL_CHAR_RE` (allowing inputs like `"\x0b*"` or `"\x0bBearer tok"` to bypass checks).
3. `config.ts` `createFetchHandler()` left `new URL(request.url, 'http://localhost')` unguarded against malformed URLs, throwing an uncaught `TypeError` instead of returning `400`.
4. `store.ts` called `new Date(ms).toISOString()` without checking ECMAScript `MAX_DATE_MS` (`8_640_000_000_000_000`), and allowed `expiresAt`/`swrUntil` arithmetic to overflow to `Infinity` (propagating `Infinity` retention seconds to `DistributedCache` adapters).
5. `form.ts` `sanitizeClonedTree()`, `cloneValue()`, `deepEqual()`, `collectLeafPaths()`, `buildDiffMap()`, and `toFormData()` lacked cycle guards on circular object graphs, and `toFormData()` called `toISOString()` on Invalid `Date` values.

## Decision
1. **Streaming & SSR (`streaming.ts`, `ssr.ts`)**:
   - Reuse `CONTROL_CHAR_RE` from `htmlInternals.ts` in `isSafeAssetHref()`, `assertSafeHttpHeaderEntry()`, `renderStreamingSsr()` `lang`, `renderSsrDocument()` `lang`, `matchesIfNoneMatch()`, and `mountEndpoints()` Bearer auth header parsing prior to `.trim()`.
2. **Fetch Handler (`config.ts`)**:
   - Guard `new URL(request.url, 'http://localhost')` in `try/catch` and return HTTP `400` `{ error: 'Invalid request URL' }`.
3. **Store Bounds (`store.ts`)**:
   - Introduce `addFinite()`, `toSafeIso()` (`Math.abs(ms) <= 8_640_000_000_000_000`), and `safeClockMs()` to prevent `RangeError: Invalid time value` and `Infinity` expiration/SWR overflow across `pruneExpired()`, `writeEntry()`, sliding TTL refresh, `inspect()`, and `DistributedCache.writeEnvelope()`.
4. **Form Cycle & Invalid Date Safety (`form.ts`)**:
   - Unify `sanitizeClonedTree()`/`cloneValue()` into cycle-safe `cloneTree()`, share `markSeenPair()` across `deepEqual()` and `buildDiffMap()`, use active-ancestor `WeakSet` tracking in `collectLeafPaths()` and `toFormData()`, and skip Invalid `Date` entries in `toFormData()`.
5. **Shared Internal Deduplication (`runtimeInternals.ts` & core modules)**:
   - Export shared `utf8Dec` (`new TextDecoder()`) and `own` (`Object.prototype.hasOwnProperty`) from `runtimeInternals.ts` and reuse `CONTROL_CHAR_RE`/`utf8`/`utf8Dec`/`own` across `i18n.ts`, `styles.ts`, `router.ts`, `data.ts`, `security.ts`, `store.ts`, `form.ts`, `seoA11y.ts`, `signals.ts`, `validator.ts`, and `env.ts` to keep `@valdevra/core` (`153578 / 153600 B` gz) and `@valdevra/core/view` (`92115 / 92160 B` min) strictly inside budget without raising limits.

## Verification
- Added `ADR-219` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`.
- Verified `@valdevra/core` gzip (`153578 B <= 153600 B`) and `@valdevra/core/view` minified (`92115 B <= 92160 B`) budgets.
