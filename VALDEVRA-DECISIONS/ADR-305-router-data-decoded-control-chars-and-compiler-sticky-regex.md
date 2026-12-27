# ADR-305: Decoded Control-Char Rejection (`router`, `data`) & Compiler Sticky-Regex Flag Fix

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `SECURE`, `STABILITY`, `LIGHTWEIGHT`, `PERFORMANCE`
- **Scope:** `src/valdevra/runtimeInternals.ts`, `src/valdevra/router.ts`, `src/valdevra/data.ts`, `src/valdevra/compiler.ts`, `packages/core/src/core.test.ts`

## Context

Under **Master Engineering Directive V8.0**, following `ADR-301`–`ADR-304`, a sweep of remaining `decodeURIComponent()` and dynamic `new RegExp()` call sites identified three concrete gaps (all reusing existing `CONTROL_CHAR_RE` imports and staying under the `153,600 B` `@valdevra/core` browser ESM gzip budget):

1. **`src/valdevra/router.ts` (`setQueryEntry`, `matchCompiledSegments`, fragment scroll):** `parseSearchParams()` accepted ASCII control characters (`\x00-\x1f\x7f`) in both `URLSearchParams` entries and decoded raw query keys/values; `matchCompiledSegments()` accepted decoded control characters in `*wildcard`, `:opt?`, and `:param` segments (missing parity with `edgeHttp.ts` and `staticRender.ts` from `ADR-301`); and fragment scrolling passed decoded `hashId` containing control characters straight to `document.getElementById()`.
2. **`src/valdevra/data.ts` (`safeDecodeUriSegment`):** Returned `decodeURIComponent(raw)` without rejecting decoded ASCII control characters (missing parity with `ssr.ts` `safeDecodeSegment()` from `ADR-302`).
3. **`src/valdevra/compiler.ts` (`replaceMatchedMaskPositions`):** Preserved the sticky `y` flag when rebuilding `new RegExp(pattern.source, ...)` (same sticky-regex bug class fixed in `ADR-304`).

## Decision

1. Extracted shared `safeDecodeUriSegment(raw)` into `src/valdevra/runtimeInternals.ts` (returning `null` on malformed percent-encoding or decoded `CONTROL_CHAR_RE` matches), removing duplicated `try/catch` blocks across `router.ts` and `data.ts` and keeping `@valdevra/core` strictly inside its `153,600 B` gzip budget.
2. Filtered `CONTROL_CHAR_RE` keys and values inside `router.ts` `setQueryEntry()`, switched `parseSearchParams()`, `matchCompiledSegments()` (`wildcard`, `optional_param`, `param`), and fragment `hashId` lookups to `safeDecodeUriSegment()`, and reused it in `data.ts`.
3. Normalized `compiler.ts` `replaceMatchedMaskPositions()` regex flags via `` `${pattern.flags.replace(/[gy]/g, '')}g` ``.
4. Added a regression test in `packages/core/src/core.test.ts`.

## Verification

- Added `ADR-305` regression test in `packages/core/src/core.test.ts` covering `parseSearchParams()` (raw + `URLSearchParams`), route matching (`:param`, `:opt?`, `*wildcard`), action URI segment decoding, and `compiler.ts` sticky-flag normalization.
- Workspace suite reaches **`500`** tests (`469` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), **`296`** ADRs, and **`366`** Markdown docs.
