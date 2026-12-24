# ADR-220: Untrimmed Control-Char Guards Across Auth/Adapter/Realtime/Storage & Shared `toSafeIso()`

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{adapters,edgeHttp,realtime,auth,storage,router,store,governance,runtimeInternals}.ts`, `packages/core/src/core.test.ts`, `packages/server/src/server.test.ts`

## Context
Following `ADR-219`, remaining Bearer/API-key/Range header parsers and `Date.toISOString()` emitters still had parity gaps:
1. `adapters.ts` `authenticateWithProvider()`, `edgeHttp.ts` `mountEdgeEndpoints()`, `realtime.ts` `parseBearerToken()`, `auth.ts` `authenticateJwtOrApiKey()` (`x-api-key` + Bearer) and `sessionMiddleware()`, and `storage.ts` `parseRangeHeader()` trimmed or regex-matched raw headers without rejecting ASCII control characters via `CONTROL_CHAR_RE`.
2. `router.ts` `generateRouteManifest()` and `edgeHttp.ts` `responseCache.inspect()` called `new Date(ms).toISOString()` without verifying ECMAScript `MAX_DATE_MS` bounds (`8_640_000_000_000_000`).

## Decision
1. **Untrimmed Control-Char Header Guards**:
   - Reuse `CONTROL_CHAR_RE` from `htmlInternals.ts` before regex matching or `.trim()` in `authenticateWithProvider()`, `mountEdgeEndpoints()`, `parseBearerToken()`, `authenticateJwtOrApiKey()` (`x-api-key` and Bearer), `sessionMiddleware()`, and `parseRangeHeader()`.
2. **Shared `toSafeIso()` & `own` Consolidation**:
   - Move `toSafeIso()` into `runtimeInternals.ts` and reuse it in `store.ts`, `router.ts` (`generateRouteManifest()`), and `edgeHttp.ts` (`responseCache.inspect()`), and reuse `own` in `governance.ts`.

## Verification
- Added `ADR-220` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`.
- `@valdevra/core` gzip remains strictly under budget (`153587 / 153600 B`).
