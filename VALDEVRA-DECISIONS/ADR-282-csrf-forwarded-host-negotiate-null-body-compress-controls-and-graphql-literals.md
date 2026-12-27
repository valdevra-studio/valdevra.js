# ADR-282: Fail-Closed CSRF `x-forwarded-host`, Null-Body `negotiateResponse()`, Compression `Cache-Control` Controls & GraphQL Literal Bounds

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/edgeHttp.ts`, `src/valdevra/middleware.ts`, `src/valdevra/graphql.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-281`, an audit of RFC 9110/9111 edge HTTP handling, compression middleware, and GraphQL literal parsing surfaced four concrete issues:

1. **`edgeHttp.ts` (`cookieCsrfGuard()`) control-char fallback**: With `trustProxy: true`, a malicious or malformed `x-forwarded-host` containing ASCII control characters was discarded and silently fell back to the raw `host` header instead of failing closed like `router.ts` and `tenancy.ts`.
2. **`edgeHttp.ts` (`negotiateResponse()`) null-body handling**: `HEAD` requests returned full negotiated payloads, and RFC 9110 null-body statuses (`101`, `204`, `205`, `304`) passed non-null bodies to `new Response(...)`, causing `TypeError` for `204`/`205`/`304`.
3. **`edgeHttp.ts` (`compressWebResponse()`) and `middleware.ts` (`compress()`) `Cache-Control` control characters**: Neither skipped compression when request or response `cache-control` headers contained ASCII control characters prior to `parseCacheControlDirectives()`, unlike `staticRender.ts` and `responseCache()`.
4. **`graphql.ts` (`parseValue()`) unbounded numeric literals**: `Number.parseInt(tok.value, 10)` accepted unsafe integers (including `Infinity`), and `Number.parseFloat(tok.value)` accepted non-finite floats (such as `1e999` -> `Infinity`).

Additionally, `edgeHttp.ts` (`appendFieldValue()`) and six sites in `graphql.ts` still called `Object.prototype.hasOwnProperty.call(...)` instead of reusing `own` from `src/valdevra/runtimeInternals.ts`.

## Decision

1. Updated `cookieCsrfGuard()` (`src/valdevra/edgeHttp.ts`) to resolve `(trustProxy && x-forwarded-host) || host` and fail closed (`undefined`, returning `403`) whenever the selected header contains ASCII control characters.
2. Updated `negotiateResponse()` (`src/valdevra/edgeHttp.ts`) to delete `content-length`/`transfer-encoding` and emit a `null` body for `HEAD` and RFC 9110 null-body statuses (`101`, `204`, `205`, `304`).
3. Added `CONTROL_CHAR_RE` bypass guards on request and response `cache-control` headers in both `compressWebResponse()` (`src/valdevra/edgeHttp.ts`) and `compress()` (`src/valdevra/middleware.ts`).
4. Updated `parseValue()` (`src/valdevra/graphql.ts`) to throw `GraphqlSyntaxError` on `Int` literals failing `Number.isSafeInteger()` and `Float` literals failing `Number.isFinite()`.
5. Reused `own.call()` from `src/valdevra/runtimeInternals.ts` in `edgeHttp.ts` (`appendFieldValue()`) and six call sites in `graphql.ts` (keeping `@valdevra/core` comfortably within its `153,600 B` gzip budget).
6. Added a comprehensive `ADR-282` regression test in `packages/server/src/server.test.ts`.

## Consequences

- Proxy-trusted CSRF verification fails closed consistently across `edgeHttp.ts`, `router.ts`, and `tenancy.ts`.
- `negotiateResponse()` complies with RFC 9110 null-body semantics for `HEAD`, `101`, `204`, `205`, and `304`.
- Compression middleware and `compressWebResponse()` consistently refuse to compress across control-character `Cache-Control` headers.
- GraphQL rejects unsafe `Int` and non-finite `Float` literals cleanly during parsing.
- External/manual release gates remain unchanged (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
