# ADR-224: Storage RFC 9110 ETag Reuse & Router `escapeJsonForScript()` Parity

- **Status:** Accepted / Verified
- **Date:** 2026-12-24
- **Categories:** Category 10 (Routing & Navigation), Category 18 (Security Engine), Category 19 (Caching Engine), Category 25 (Storage Infrastructure)
- **Files Changed:**
  - `src/valdevra/storage.ts`
  - `src/valdevra/router.ts`
  - `packages/server/src/server.test.ts`
  - `packages/core/src/core.test.ts`
  - `VALDEVRA-IMPLEMENTATION-STATUS.md`

## Context

1. `src/valdevra/storage.ts` maintained a private duplicate `matchesIfNoneMatchHeader()` helper with three RFC 9110 / security defects compared to `matchesIfNoneMatch()` in `src/valdevra/ssr.ts`:
   - It did not reject ASCII control characters (`CONTROL_CHAR_RE`) in `If-None-Match` or `ETag`.
   - It checked `trimmed[i - 1] !== '\\'` instead of counting consecutive preceding backslashes, misparsing even-backslash quoted tags like `"a\\", "target"`.
   - It did not guard against empty opaque ETag targets (e.g. `""` or `W/`).
2. `src/valdevra/router.ts` (`defaultRouteDocumentHtml()`) duplicated inline JSON-script escaping for `__VALDEVRA_ROUTE_STATE__` and omitted `&` → `\u0026` escaping compared to `escapeJsonForScript()` in `src/valdevra/htmlInternals.ts`.

## Decision

1. Delete `matchesIfNoneMatchHeader()` from `src/valdevra/storage.ts` and import/call the shared RFC 9110 `matchesIfNoneMatch()` from `src/valdevra/ssr.ts` inside `serveDownloadResponse()`.
2. Reuse `escapeJsonForScript()` from `src/valdevra/htmlInternals.ts` inside `defaultRouteDocumentHtml()` in `src/valdevra/router.ts`.

## Consequences

- Zero duplicate ETag parser in `storage.ts` and consistent RFC 9110 weak/backslash/control-char handling across SSR, Edge HTTP, ISR, and Storage downloads.
- Consistent `<`, `>`, `&`, `\u2028`, `\u2029` inline-script JSON escaping across `compiler.ts`, `data.ts`, `seoA11y.ts`, and `router.ts`.
