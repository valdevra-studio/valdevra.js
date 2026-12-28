# ADR-341: SSR and Static Render Boundary Guards

- **Date:** 2026-12-28
- **Status:** Accepted
- **Scope:** `src/valdevra/ssr.ts`, `src/valdevra/staticRender.ts`, `packages/server/src/server.test.ts`
- **Browser Core Impact:** `0 B` (neither module is imported or re-exported by `@valdevra/core`)

## Context

Under **Master Engineering Directive V8.0**, a boundary-safety and state-isolation audit of `src/valdevra/ssr.ts` and `src/valdevra/staticRender.ts` identified several places where malformed or non-plain-object inputs could bypass runtime validation, inject numeric array keys into parameter/query/header maps, crash on `.map()` / `.indexOf()` / `String()`, or allow callers to mutate cached ISR `tags` arrays in place.

## Decisions

1. **`src/valdevra/ssr.ts`**
   - Guard `matchesIfNoneMatch()` with explicit `typeof === 'string'` checks on both `ifNoneMatch` and `etag`.
   - Guard `renderSsrDocument()` against non-string `options.lang` and `options.headTags`.
   - Require non-null plain (non-array) objects inside `mergeSafeStringProps()` so arrays or primitives cannot inject numeric keys into `resolvedParams` or `resolvedQuery`.
   - Filter `compileAppRoutes()` `pages` and `endpoints` to valid objects with string `path` values, and coerce non-string `rawPath` to `''` in `renderPage()` so invalid paths return clean `404` responses instead of throwing.
   - Guard `mountEndpoints()` against non-array `endpoints`, invalid endpoint entries, non-object/array `options`, non-object/array `req.headers`/`req.query`/`req.params`, and non-string elements inside header arrays (avoiding `String(v[0])`).
   - Guard `createRenderCache()` against non-object/array `options`, `opts`, and `optionsOut`; ignore non-string tags in `normalizeRenderTag()`; reject non-string `contentType` and `cacheControl` values in `toResponse()`; and verify `Array.isArray(result.artifact.tags)` before joining.

2. **`src/valdevra/staticRender.ts`**
   - Restrict `normalizeStaticTag()` to string inputs (returning `''` for non-strings).
   - Guard `renderStaticArtifact()` when a dynamic `route.tags(data, params)` function returns a non-array value.
   - Validate `options` in `buildStaticSite()` and `createIsrEngine()` (throwing `TypeError` for null/non-object/array options), filter `routes` and `initialArtifacts`, guard `getStaticPaths()` return values with `Array.isArray(...)`, skip non-object/array parameter records, and copy only string parameter values.
   - In `createIsrEngine()`: guard non-string URLs in `resolve()` (returning clean `400`), guard `reqOptions`/`reqOptions.headers`/`revalidatePath(rawPath)`/`toFetchResponse(res, options)`, check `Array.isArray(entry.tags)` in `revalidateTag()`, and defensively clone `tags` (`[...tags]`) across `resolve()` and `getCachedSnapshot()` so callers cannot mutate cached entry tags in place.

## Consequences

- Malformed runtime inputs fail closed or are safely ignored without throwing unhandled exceptions, polluting parameter/header maps with array indices, or coercing arbitrary objects into headers/tags.
- Cached ISR artifact tags are isolated from caller mutation.
- Covered by the `ADR-341` regression test in `packages/server/src/server.test.ts`.
- Total ADRs: `332`. Workspace tests: `564`. Verified Markdown docs: `402`.
