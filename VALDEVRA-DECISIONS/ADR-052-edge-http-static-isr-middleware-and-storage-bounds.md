# ADR-052: Edge HTTP Streaming/CSRF/Cache Bounds, Static/ISR Validation, Middleware Hygiene & Storage Safety

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 57
- **Categories**: Category 11 (Server & HTTP Infrastructure), Category 12 (SSR, Static Generation & Hydration), Category 19 (Caching Engine), Category 25 (Storage Infrastructure), Category 31 (Testing & Regression Coverage), Category 36 (Documentation)

## Context

Targeted adversarial and edge-case audits across `src/valdevra/edgeHttp.ts`, `src/valdevra/staticRender.ts`, `src/valdevra/middleware.ts`, and `src/valdevra/storage.ts` surfaced multiple failure modes:

1. **Edge HTTP body limits, proxy trust, cookies/sessions, caches & ETag parity (`edgeHttp.ts`)**:
   - `parseRequestBody()` lacked `Number.isFinite()` normalization on `maxBodyBytes`, `maxFields`, `maxFiles`, and `maxFileBytes` (so `NaN` silently disabled `413` caps) and buffered the full `request.arrayBuffer()` in memory before checking `maxBodyBytes` on chunked streams without `Content-Length`.
   - `cookieCsrfGuard()` unconditionally trusted `x-forwarded-host` without an explicit `trustProxy` opt-in.
   - `serializeCookie()` lacked CR/LF/semicolon validation on `Path`/`Domain`, finite checks on `Max-Age`, and valid-`Date` checks on `Expires`, while `createSessionManager()` lacked finite `ttlSec` and `nowMs` guards.
   - `responseCache()`, `resolveStaticAssetCachePolicy()`, `compressWebResponse()`, `createFetchHandler()`, and `attachGracefulShutdown()` lacked `Number.isFinite()` bounds (causing `NaN`/`Infinity` to disable entry/memory LRU limits or throw `RangeError` in `inspect()`), `defaultKeyFn` and `matchPathPattern()` missed `__proto__`/`constructor`/`prototype` key guards, `responseCache()` checked only exact single-tag `If-None-Match` values instead of RFC comma-separated lists / `*`, and `toWebResponse()` left stale `content-length` headers on `204`/`304`.
2. **Static & ISR rendering bounds and query/ETag safety (`staticRender.ts`)**:
   - `normalizeRoutePath()` and `matchStaticRoutePattern()` assigned query/route keys directly without filtering `__proto__`/`constructor`/`prototype`.
   - `createIsrEngine()`, `renderStaticArtifact()`, and `buildStaticSite()` accepted non-finite `maxCachedPages`/`maxMemoryBytes`/`revalidateSeconds`/`nowMs` (allowing `Infinity` to bypass bounded LRU or `NaN` timestamps to throw `RangeError`), checked `if-none-match` by single equality only, and left `content-length` on `304`/`204` Fetch responses.
3. **Middleware hygiene (`middleware.ts`)**:
   - `cors()` and `requestId()` did not reject CR/LF/control characters in configured headers or reflected request origins, and `compress()` lacked `Number.isFinite()` normalization on `thresholdBytes`.
4. **Storage streaming & quota bounds (`storage.ts`)**:
   - `sliceToStream()` and storage adapters evaluated `Math.max(256, Number.NaN)` to `NaN`, causing infinite 0-byte `ReadableStream` loops; `list()` pagination `limit`, `maxFileSizeBytes`, `maxTotalBytes`, `ttlSeconds`, signed-URL `maxBytes`, and `checkStorageHealth()` `timeoutMs`/`degradedUtilizationThreshold` lacked finite validation; `customMetadata` cloned without prototype-key filtering; and `serveDownloadResponse()` matched `If-None-Match` by single equality only.

## Decision

1. **Harden `src/valdevra/edgeHttp.ts`**: Add finite integer normalization helpers and shared `matchesIfNoneMatch()`, stream `request.body` incrementally in `parseRequestBody()` to abort oversized chunked payloads immediately (`413`), require `trustProxy: true` before reading `x-forwarded-host` in `cookieCsrfGuard()`, enforce CRLF/finite/Date validation in `serializeCookie()` and `createSessionManager()`, guard prototype keys in query/path extraction, normalize cache/policy/compression/shutdown bounds, and strip `content-length`/`transfer-encoding` on `204`/`304`.
2. **Harden `src/valdevra/staticRender.ts`**: Filter prototype keys in query and route param extraction, normalize finite ISR LRU limits/TTLs/clocks, reuse `matchesIfNoneMatch()` for RFC conditional `304` responses, and strip `content-length`/`transfer-encoding` in `toFetchResponse()` on `204`/`304`.
3. **Harden `src/valdevra/middleware.ts`**: Reject CR/LF/control characters in `cors()` headers and ignore control-char request `Origin` headers, enforce `/^[a-z0-9-]+$/` on `requestId()` header names, and normalize `compress()` `thresholdBytes`.
4. **Harden `src/valdevra/storage.ts`**: Normalize `chunkSizeBytes`, `list` limits, file/total quotas, health probe thresholds/timeouts, and `ttlSeconds`/`expiresAt`/`maxBytes` validations, scrub `__proto__`/`constructor`/`prototype` in `customMetadata`, and support RFC comma-separated / `*` `If-None-Match` in `serveDownloadResponse()`.

## Consequences

- **Positive**: Eliminates chunked memory-exhaustion before `413`, default proxy host CSRF spoofing, `NaN`/`Infinity` cache/ISR/quota bypasses, storage `NaN` stream infinite loops, cookie/CORS header injection, and prototype-polluting query/metadata assignments with zero external runtime dependencies.
- **Verification**: Covered by new Phase 57 regression tests in `src/valdevra/valdevra.test.ts` (`48` root tests) and `packages/server/src/server.test.ts` (`121` non-React workspace tests) plus full workspace/CLI/compatibility/pack/audit/docs/production-server gates.
