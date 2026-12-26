# ADR-277: Realtime Control-Char Guards, Storage Safe-Integer Ranges, OpenAPI `205` & Node Adapter `101`

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/realtime.ts`, `src/valdevra/storage.ts`, `src/valdevra/openapi.ts`, `src/valdevra/adapters.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-276`, a targeted audit of HTTP header handling, token ingestion, byte-range parsing, generated API clients, and Node HTTP response serialization identified four remaining protocol/hygiene gaps:

1. **`src/valdevra/realtime.ts`**: While `parseBearerToken()` already rejected ASCII control characters, direct `ctx.token` (`attachConnection`), `parsed.data.token` (`channel:join`), and `subOptions.token` (`createSseSubscription`) were forwarded without checking `CONTROL_CHAR_RE`. In addition, `normalizeHeaders()` did not filter header names or values containing ASCII control characters or non-string runtime values, and duplicated `Object.defineProperty` instead of reusing the already-imported `setOwn()` helper.
2. **`src/valdevra/storage.ts`**: `parseRangeHeader()` validated `suffixLength`, `start`, and `end` with `Number.isFinite()` instead of `Number.isSafeInteger()`. Byte offsets exceeding `Number.MAX_SAFE_INTEGER` (`2^53 - 1`) lose precision in IEEE 754 float64 arithmetic and should fail cleanly as `'unsatisfiable'` (`416 Range Not Satisfiable`).
3. **`src/valdevra/openapi.ts`**: `generateTypeScriptClient()` treated only status `204` as a no-content response, omitting RFC 9110 §15.3.6 `205 Reset Content` (also a null-body status where calling `res.json()` or returning a parsed body is incorrect).
4. **`src/valdevra/adapters.ts`**: `createNodeHttpRequestListener()` skipped body writes for `HEAD`, `204`, `205`, and `304`, omitting RFC 9110 null-body status `101 Switching Protocols` (already handled across `edgeHttp.ts`, `middleware.ts`, and `testHttp.ts`).

## Decision

1. Added `sanitizeToken()` in `src/valdevra/realtime.ts` to reject non-string or control-character tokens and applied it in `attachConnection()`, `channel:join`, and `createSseSubscription()`. Hardened `normalizeHeaders()` to skip control-character header keys/values and non-string values while reusing `setOwn()`.
2. Tightened `parseRangeHeader()` in `src/valdevra/storage.ts` to enforce `Number.isSafeInteger()` on `suffixLength`, `start`, and `end`.
3. Updated `generateTypeScriptClient()` in `src/valdevra/openapi.ts` to treat both `204` and `205` as no-content responses at both the type level (`Promise<void>`) and runtime guard (`if (res.status === 204 || res.status === 205) return undefined`).
4. Added `webResponse.status === 101` to the null-body response guard in `createNodeHttpRequestListener()` (`src/valdevra/adapters.ts`).
5. Added a regression test in `packages/server/src/server.test.ts` covering all four paths.

## Consequences

- Direct realtime tokens and headers can no longer smuggle ASCII control characters past the bearer-token check, and `realtime.ts` reuses `setOwn()` consistently.
- Storage range parsing fails closed with `416` on unsafe integer byte offsets above `2^53 - 1`.
- Generated OpenAPI clients handle `205 Reset Content` consistently with `204 No Content`.
- Node HTTP adapter response handling matches `edgeHttp.ts`, `middleware.ts`, and `testHttp.ts` across all RFC 9110 null-body statuses (`101`, `204`, `205`, `304`).
- External/manual release gates remain unchanged (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
