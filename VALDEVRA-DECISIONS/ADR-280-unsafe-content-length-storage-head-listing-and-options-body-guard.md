# ADR-280: Unsafe Huge `Content-Length` Guards & Storage `HEAD` Listing / `?limit=` Validation

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/storage.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/cloudArtifacts.ts`, `src/valdevra/integrations.ts`, `packages/server/src/server.test.ts`, `packages/ai-models/src/ai-models.test.ts`

## Context

Following `ADR-279`, an audit of `content-length` pre-checks, HTTP method handling, and query-parameter parsing across non-core server and AI modules identified two real gaps (and verified one non-issue):

1. **Unsafe huge `content-length` pre-check bypass**: `storage.ts` (`createHttpHandler`), `ai/models/resilience.ts` (`readSafeModelJson`), and `cloudArtifacts.ts` (`readCloudTextWithLimit`) used `Number.isFinite(cl) && cl > maxBytes`, while `integrations.ts` (`readBoundedResponseText`) used `Number.isSafeInteger(cl) && cl > maxBytes`. A digit-only `content-length` overflowing IEEE 754 float64 (`Infinity`) or exceeding `Number.MAX_SAFE_INTEGER` skipped the upfront rejection guard (forcing stream reads before failing).
2. **`src/valdevra/storage.ts` (`createHttpHandler` direct listing)**: Returned `400 Storage object key is required` for `HEAD` requests against the collection URL instead of `200` headers-only (RFC 9110 §9.3.2), and forwarded raw `Number(limitParam)` without validating positive safe-integer bounds.
3. **`src/valdevra/edgeHttp.ts` (`createFetchHandler`) — verified safe**: Because `EndpointDefinition['method']` (`HttpMethod`) is strictly `'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'`, `method !== 'GET' && method !== 'DELETE'` after `ep.method !== method` already narrows to `'POST' | 'PUT' | 'PATCH'`. Adding `'HEAD'` or `'OPTIONS'` checks caused TypeScript `TS2367` (no overlap) and was intentionally omitted.

## Decision

1. Standardized upfront digit-only `content-length` checks across `storage.ts`, `ai/models/resilience.ts`, `cloudArtifacts.ts`, and `integrations.ts` to reject `!Number.isSafeInteger(cl) || cl > maxBytes` immediately (cancelling any response body stream).
2. Updated `createHttpHandler()` (`src/valdevra/storage.ts`) to handle `HEAD` on collection listings (`200`, `null` body) and validate `?limit=` as a positive safe integer (returning `400` on invalid values and clamping to `1000`).
3. Kept `createFetchHandler()` (`src/valdevra/edgeHttp.ts`) unchanged since `HttpMethod` already excludes `HEAD` and `OPTIONS` from matched endpoint body/schema validation.
4. Added regression tests in `packages/server/src/server.test.ts` and `packages/ai-models/src/ai-models.test.ts`.

## Consequences

- Overflowing or unsafe-integer `content-length` headers are rejected upfront across storage, integrations, cloud artifacts, and AI model JSON readers.
- Direct storage HTTP collection listings satisfy RFC 9110 `HEAD` semantics and reject malformed `?limit=` query parameters cleanly.
- No redundant unreachable branches exist in `createFetchHandler()`.
- External/manual release gates remain unchanged (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
