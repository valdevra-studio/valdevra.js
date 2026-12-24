# ADR-228: Shared `readHeaderCI()` Consolidation, Action `Referer` & Integration Outbound Control-Char Guards

- **Status**: Accepted
- **Date**: 2026-12-24
- **Scope**: `src/valdevra/{auth,middleware,data,integrations}.ts`, `packages/{core,server}/src/*.test.ts`

## Context

Following `ADR-227`, a scan of case-insensitive header helpers and outbound/redirect parsing uncovered four focused issues:

1. **`auth.ts` `readHeaderCaseInsensitive()`** checked `headers[lower] !== undefined` without verifying own-property ownership, allowing inherited prototype properties on plain header objects to match inside `sessionMiddleware()`.
2. **`middleware.ts` `readHeader()`** duplicated `runtimeInternals.ts`'s shared `readHeaderCI()`.
3. **`data.ts` `createActionHandler()`** trimmed `Referer` before testing `HTTP_HIER_RE` without checking `CONTROL_CHAR_RE` on the untrimmed header value when deriving HTML redirect fallbacks.
4. **`integrations.ts` `executeExternalApi()`** filtered outbound request headers with only `/[\r\n\0]/` (missing other ASCII control characters and `UNSAFE_KEYS`), and placed resolved credentials into `Authorization` / custom headers/query params without checking `CONTROL_CHAR_RE`.

## Decision

1. Delegate `auth.ts` `readHeaderCaseInsensitive()` to shared `readHeaderCI()` from `runtimeInternals.ts` (enforcing own-property lookup).
2. Replace `middleware.ts`'s duplicate `readHeader()` with `readHeaderCI as readHeader` from `runtimeInternals.ts`.
3. Guard `data.ts` `createActionHandler()` redirect fallback with `!CONTROL_CHAR_RE.test(ref)` before `ref.trim()`.
4. Reuse `CONTROL_CHAR_RE` and `UNSAFE_KEYS` in `integrations.ts` `executeExternalApi()` header filtering, and reject resolved credentials containing ASCII control characters with `ValdevraSecretError('INVALID_HEADER', ...)`.

## Consequences

- Own-property-safe header lookup across `edgeHttp`, `middleware`, and `auth` via a single shared helper.
- Full ASCII control-character protection on action `Referer` redirects, outbound integration request headers, and resolved integration credentials.
- Net code reduction in `@valdevra/core` and zero new runtime dependencies.
