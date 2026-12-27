# ADR-319: GraphQL GET Mutation Blocking, API Record-Value Control-Char Guards, Tenancy Validation, and OpenAPI Schema Bounds

## Status
Accepted (2026-12-27)

## Context
A live V8.0 repository audit at `ADR-318` identified five concrete hardening and correctness gaps outside `@valdevra/core` browser bundles:
1. **`server.ts` `/api/graphql` (HTTP GET/POST):** Unlike the portable `createGraphqlHandler()` in `src/valdevra/graphql.ts`, Express `GET /api/graphql` still executed mutation operations over HTTP GET (returning `200` instead of `405 Allow: POST`), neither GET nor POST validated `CONTROL_CHAR_RE` on `operationName`, and `POST /api/graphql` silently coerced non-plain-record JSON bodies (e.g. arrays `[]`) to `{}`.
2. **`server.ts` `/api/valdevra/rsc/action`:** Whitespace-only `x-valdevra-action` header values bypassed empty checks prior to lookup, and control-character header values were not rejected proactively.
3. **`server.ts` record-value control characters:** `hasControlCharsInRecordKeys()` only inspected object keys, leaving string values unvalidated for `define` (`/compiler/compile`, `/compiler/bundle`), `credentials` (`/integrations/configure`, `/integrations/rotate`), and `headers` (`/integrations/api-proxy`).
4. **`src/valdevra/tenancy.ts`:** `registerTenant()` validated control characters on `input.id`, but not on `input.slug` (which silently stripped control chars during normalization) or `input.name` (which stored them verbatim), and did not guard non-string inputs.
5. **`src/valdevra/ai/protocols/openapi.ts`:** `derefSchema()` lacked a non-cyclic recursion depth bound and `!Array.isArray(v)` guards on `properties`/`items`/`additionalProperties`, while `validateAgainstJsonSchemaNode()` allowed `Infinity`/`-Infinity` for `type: "number"` and iterated `schema.required` without `Array.isArray()` or `UNSAFE_POINTER_KEYS` checks.

Additionally, `src/valdevra/analytics/snapshots.ts` carried a stale `ADR-300` label inside `createAnalyticsSnapshotStore()`.

## Decision
Apply targeted, zero-core-bloat fixes strictly outside `@valdevra/core` browser bundles:
1. **`server.ts`:** Import `parseGraphqlDocument` from `./src/valdevra/graphql.ts`; add `hasControlCharsInRecordValues()`; reject GET GraphQL mutations with `405` + `Allow: POST` + `Cache-Control: no-store`; validate `operationName` and plain-record POST bodies on `/api/graphql`; reject control-char and trim whitespace `x-valdevra-action` headers on `/api/valdevra/rsc/action`; validate record string values on compiler `define`, integration `credentials`, and API proxy `headers`.
2. **`src/valdevra/tenancy.ts`:** Reject non-string or control-character `input.slug` and `input.name` with `ValdevraTenantError('INVALID_TENANT', ..., 400)` before slug normalization or storage.
3. **`src/valdevra/ai/protocols/openapi.ts`:** Add `MAX_DEREF_DEPTH = 32` and `!Array.isArray(v)` guards in `derefSchema()`; enforce `Number.isFinite(value)`, `Array.isArray(schema.required)`, and `UNSAFE_POINTER_KEYS` filtering in `validateAgainstJsonSchemaNode()`.
4. **`src/valdevra/analytics/snapshots.ts`:** Sync metadata and default snapshot labels cleanly to `ADR-319` (`310` ADRs, `531` workspace tests).

Note on repository URL consistency: Root `package.json`, all 12 workspace `package.json` manifests, `README.md`, `SECURITY.md`, and `scripts/workflows.test.mjs` uniformly enforce `https://github.com/valdevra/valdevra.js` (keeping it unchanged).

## Verification
- Regression tests added in `packages/server/src/server.test.ts` and `packages/ai-protocols/src/ai-protocols.test.ts` (`529 -> 531` workspace tests).
- Live HTTP smoke checks added to `scripts/test-production-server.mjs` for GET GraphQL mutation `405`, control-char `operationName`, non-object POST body, whitespace `x-valdevra-action`, and record-value control-char rejections.
- Verified with zero changes to `@valdevra/core` browser bundle bytes or runtime dependency count (`0`).
- ADRs: `309 -> 310`; Markdown docs: `379 -> 380`.
