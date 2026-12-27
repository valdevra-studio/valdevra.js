# ADR-281: Shared `isContentLengthExceeded()` Guard & Missed Unsafe-Integer Pre-Checks

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/runtimeInternals.ts`, `src/valdevra/ai/protocols/security.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/graphql.ts`, `src/valdevra/rsc.ts`, `src/valdevra/storage.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/integrations.ts`, `src/valdevra/auth.ts`, `src/valdevra/data.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/router.ts`, `packages/server/src/server.test.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`

## Context

Following `ADR-280`, a repository-wide audit of `content-length` limit pre-checks found two remaining gaps:

1. **Nine missed unsafe-integer pre-checks across eight modules**: `ai/protocols/security.ts` (`readBoundedText`), `graphql.ts` (`readBoundedGraphqlText`), `rsc.ts` (`readActionBody`), `storage.ts` (signed upload `PUT`/`POST`), `auth.ts` (`readOAuthTextWithLimit`), `data.ts` (`readLimitedText` and `createActionHandler` multipart check), `edgeHttp.ts` (`parseRequestBody`), and `router.ts` (`parseActionRequestPayload`) still called raw `Number(contentLength)` without digit-only / `Number.isSafeInteger()` guards. A huge digit-only `content-length` overflowing IEEE 754 float64 (`Infinity`) or exceeding `Number.MAX_SAFE_INTEGER` bypassed upfront rejection and forced streaming reads before failing.
2. **Four duplicated inline checks**: `storage.ts` (direct upload), `ai/models/resilience.ts`, `cloudArtifacts.ts`, and `integrations.ts` each duplicated the same `/^\d+$/` + `!Number.isSafeInteger(cl) || cl > maxBytes` logic introduced in `ADR-280`.

All `11` target modules already imported from `src/valdevra/runtimeInternals.ts`, allowing complete consolidation with zero new module edges.

## Decision

1. Exported `isContentLengthExceeded(rawHeader, maxBytes)` from `src/valdevra/runtimeInternals.ts`, trimming the header, requiring digits-only format via inline `/^\d+$/` (deferring malformed non-numeric values such as `'abc'`, `'-5'`, or `'1e5'` to actual streaming byte counting), and returning `true` when `!Number.isSafeInteger(declared) || declared > maxBytes`. Also reused existing `own.call()` in `readHeaderCI()` so `@valdevra/core` stays inside its `153,600 B` (`150 KiB`) browser gzip budget.
2. Replaced all `13` upfront `content-length` limit pre-checks across the `11` modules listed above with `isContentLengthExceeded()`. In `edgeHttp.ts` (`parseRequestBody()`), `details.declaredBytes` preserves the safe integer when representable or the raw trimmed string on unsafe-integer overflow (avoiding `Infinity`).
3. Left `edgeHttp.ts` (`compressWebResponse()` threshold check) intentionally untouched because an invalid or unsafe header safely falls through to check actual `rawBytes.byteLength`.
4. Added regression tests in `packages/server/src/server.test.ts` (helper boundaries + `graphql`, `rsc`, `storage` signed upload, `data` JSON/multipart, `auth` OIDC discovery stream cancel, `edgeHttp`, and `router` action) and `packages/ai-protocols/src/ai-protocols.test.ts` (`readBoundedText` stream cancel and malformed-header fallback).

## Consequences

- Every upfront `content-length` payload-limit guard in the framework shares a single tested helper (`isContentLengthExceeded()`), closing all `9` remaining unsafe-integer bypasses and eliminating `4` duplicate inline checks.
- No new module dependencies or runtime dependencies were introduced.
- External/manual release gates remain unchanged (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
