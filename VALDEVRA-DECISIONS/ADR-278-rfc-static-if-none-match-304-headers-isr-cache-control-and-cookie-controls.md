# ADR-278: Static Asset `If-None-Match` Method Guard, `304` Length Header Strip, ISR RFC `Cache-Control` & Cookie Control-Char Filter

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/edgeHttp.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/testHttp.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-277`, a targeted audit of conditional requests, `304 Not Modified` responses, ISR cache bypass logic, and HTTP test-client cookie serialization identified four non-core hygiene gaps:

1. **`src/valdevra/edgeHttp.ts` (`createStaticAssetResponse`)**: Evaluated `If-None-Match` and returned `304 Not Modified` regardless of HTTP method. Under RFC 9110 §13.1.2, `304` applies only to `GET` and `HEAD`.
2. **`src/valdevra/edgeHttp.ts` (`responseCache`)**: When rewriting a `MISS` or `HIT` response to `304 Not Modified`, left representation headers (`content-length`, `transfer-encoding`) attached to `ctx.res.headers` for downstream middleware inspecting the context object directly.
3. **`src/valdevra/staticRender.ts` (`createIsrEngine`)**: Used a naive regex (`CACHE_BYPASS_DIRECTIVE_RE`) on request `Cache-Control` headers, causing false bypasses on quoted extensions such as `ext="a, no-store"` and failing to bypass on headers containing ASCII control characters.
4. **`src/valdevra/testHttp.ts` (`createTestHttpClient`)**: Filtered cookie names only with `/[;=\r\n\0]/`, omitting other ASCII control characters (`\x01-\x09`, `\x0b-\x0c`, `\x0e-\x1f`, `\x7f`) already matched by the imported `CONTROL_CHAR_TEST_HTTP_RE`.

Note: `normalizeRequestHeaders()` in `edgeHttp.ts` was intentionally left intact because `responseCache` relies on seeing raw control-character `Cache-Control` headers to force a cache `BYPASS` (`ADR-274`).

## Decision

1. Restricted `304 Not Modified` evaluation in `createStaticAssetResponse()` (`src/valdevra/edgeHttp.ts`) to `GET` and `HEAD`.
2. Deleted `content-length` and `transfer-encoding` from `ctx.res.headers` on both `MISS` and `HIT` `304` rewrites in `responseCache()` (`src/valdevra/edgeHttp.ts`).
3. Replaced `CACHE_BYPASS_DIRECTIVE_RE` in `src/valdevra/staticRender.ts` with shared `parseCacheControlDirectives()` from `runtimeInternals.ts` plus an explicit `CONTROL_CHAR_RE` bypass guard.
4. Replaced `/[;=\r\n\0]/` cookie-key checks in `createTestHttpClient()` (`src/valdevra/testHttp.ts`) with `/[;=]/` plus the existing `CONTROL_CHAR_TEST_HTTP_RE`.
5. Added a regression test in `packages/server/src/server.test.ts` covering all four fixes.

## Consequences

- Static asset conditional `304` handling now aligns with RFC 9110 §13.1.2.
- `responseCache()` `304` responses drop stale `content-length`/`transfer-encoding` headers cleanly at the middleware layer.
- `staticRender.ts` shares the same quoted-string-aware RFC 9111 `Cache-Control` parser as `edgeHttp.ts` and `middleware.ts`, eliminating regex duplication and control-character blind spots.
- Test client cookie serialization rejects all ASCII control characters in cookie names.
- All changes sit outside `@valdevra/core` (`0 B` browser core bundle impact). External/manual release gates remain unchanged (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
