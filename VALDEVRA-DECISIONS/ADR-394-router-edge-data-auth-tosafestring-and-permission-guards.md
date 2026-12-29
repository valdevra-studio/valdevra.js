# ADR-394: Router, Edge HTTP, Data Action & OAuth `toSafeString()` / Permission-Type Boundary Guards

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `src/valdevra/{router,edgeHttp,data,auth}.ts`, `packages/{core,server}/src/*.test.ts`, `CHANGELOG.md`, analytics & status records

## Context

Targeted scans of remaining raw `String(...)` conversions across core HTTP, routing, action authorization, and OAuth profile mapping paths uncovered four boundary gaps:

1. `src/valdevra/router.ts`: `mergeChainMeta()`, `resolveCacheConfig()`, and `collectCacheTags()` called raw `String(t)` on cache tag entries (and `collectCacheTags()` assumed `seg.cache.tags(ctx)` always returned an array). `handleRequest()` also called `headers.set('cache-control', String(state.meta.cacheControl))` without `toSafeString()` or `CONTROL_CHAR_RE` validation.
2. `src/valdevra/edgeHttp.ts`: `normalizeRequestHeaders()` and `responseCache()`'s cache-key query merger called raw `String(v)` on header/query values, allowing null-prototype or throwing-`toString` values to throw during header normalization or cache-key construction.
3. `src/valdevra/data.ts`: `createActionRegistry().execute()` coerced `user.permissions` items via `rawPerms.map((p) => String(p))`, allowing a throwing object to raise an uncaught exception or a non-string object with a custom `toString()` to spoof a permission string.
4. `src/valdevra/auth.ts`: `defaultMapProfile()` called raw `String(idCandidate)` instead of the shared `toSafeString()` helper.

## Decision

1. In `src/valdevra/router.ts`, extract `addSafeTags()` (converting tags via `toSafeString()`, skipping empty strings, and guarding non-array `meta.tags` / dynamic `seg.cache.tags(ctx)`), guard `state.meta.cacheControl` with `toSafeString()` plus `!CONTROL_CHAR_RE.test(cc)` before setting the `cache-control` header, and deduplicate repeated `resolveRequest()` redirect/error blocks via `failState()`/`followRedirect()` plus shared `redirectOpts` and `HEAD`/header handling in `createRouteRequestHandler()` (keeping `@valdevra/core` strictly under its `153,600 B` gzip budget and shrinking the tarball).
2. In `src/valdevra/edgeHttp.ts`, replace raw `String(v)` with `toSafeString(v)` in `normalizeRequestHeaders()` and `responseCache()` query merging.
3. In `src/valdevra/data.ts`, filter `user.permissions` strictly to strings (`rawPerms.filter((p): p is string => typeof p === 'string')`) instead of coercing arbitrary values with `String(p)`.
4. In `src/valdevra/auth.ts`, replace raw `String(idCandidate)` in `defaultMapProfile()` with `toSafeString(idCandidate)`.
5. Add regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`604 -> 606` workspace tests) and synchronize `CHANGELOG.md`, analytics, and status docs to `ADR-394` (`385` ADRs, `455` verified Markdown docs, `snap-0002-adr-394`).

## Consequences

- Router cache metadata, Edge HTTP caching, Server Action permission checks, and OAuth profile mapping safely reject or neutralize null-prototype, throwing-`toString`, non-string, and control-character boundary inputs with zero extra dependencies and negligible bundle impact.
- External gates (`gitAvailable: false`, `pnpm` / Yarn Modern PnP, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live external provider credentials, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra/valdevra.js` vs `valdevra-studio/valdevra.js` `repository.url` mismatch) remain honestly open.
