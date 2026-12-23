# ADR-181: Streaming Blank `lang` Parity, SSE Null-Body `toResponse()`, RenderCache Tag Normalization & HMR Query Preservation

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/streaming.ts`, `src/valdevra/ssr.ts`, `src/valdevra/compiler.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context
A targeted pass across streaming SSR, SSE responses, render caching, and compiler live reload found four remaining parity and robustness gaps:

1. `renderStreamingSsr()` in `src/valdevra/streaming.ts` still emitted `lang=""` for empty or whitespace-only `options.lang` values instead of matching `renderSsrDocument()`'s `'en'` fallback (`ADR-179`).
2. `createSseStream().toResponse()` passed the live `ReadableStream` to `new Response(stream, { status })` even for null-body HTTP statuses (`101`, `204`, `205`, `304`), which throws a `TypeError` in standard Web Fetch.
3. `createRenderCache().invalidateTag()` in `src/valdevra/ssr.ts` forwarded raw, un-normalized tag strings to the underlying tag cache even though `getOrRenderHtml()` strips CRLF/NUL and trims tags, causing padded/dirty invalidation calls to miss cached entries.
4. `createLiveReloadScript()`'s `refreshStyles()` in `src/valdevra/compiler.ts` dropped all stylesheet query parameters via `withoutHash.split("?")[0]` instead of preserving non-`v` parameters such as font families.

## Decision
1. Normalize `options.lang?.trim() || 'en'` in `renderStreamingSsr()`.
2. In `createSseStream().toResponse()`, close the stream and return `new Response(null, { status, headers })` (removing `content-length` and `transfer-encoding`) for `101`, `204`, `205`, and `304`.
3. Reuse a shared `normalizeRenderTag()` helper across both `createRenderCache().getOrRenderHtml()` and `invalidateTag()`.
4. Preserve non-`v` query parameters when appending or updating `v=<rev>` inside `createLiveReloadScript()`'s `refreshStyles()`.

## Consequences
- Zero new runtime dependencies and no `node:*` imports in browser bundles.
- Streaming SSR matches SSR/SSG/ISR `lang` handling, SSE `toResponse()` cannot crash on null-body statuses, render-cache tag invalidation matches stored normalized tags consistently, and CSS live reload preserves meaningful stylesheet query parameters.
