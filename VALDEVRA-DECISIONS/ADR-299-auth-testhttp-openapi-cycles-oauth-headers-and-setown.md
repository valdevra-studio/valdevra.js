# ADR-299: `auth`/`testHttp`/`openapi` `WeakSet` Cycle Guards, OAuth Header Token Guard & `setOwn` Consolidation

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `LIGHTWEIGHT`, `PERFORMANCE`, `SECURE`, `STABILITY`

## Context

Under **Master Engineering Directive V8.0**, a live repository audit following `ADR-298` verified zero mandatory external runtime dependencies across all `12` workspace packages, inspected remaining raw `Object.defineProperty(` sites and JSON sanitizers outside `src/valdevra/ai/`, and identified three security/stability gaps (all inside `@valdevra/server`, zero impact on the `@valdevra/core` `153,600 B` browser ESM gzip budget):

1. **Missing `WeakSet` cycle guards in JSON sanitizers:** `sanitizeAuthValue()` (`src/valdevra/auth.ts`), `sanitizeTestHttpJson()` (`src/valdevra/testHttp.ts`), and the generated standalone client `sanitizeJson()` (`src/valdevra/openapi.ts`) relied solely on `depth > 32` instead of explicitly rejecting circular references while still allowing shared non-circular DAG references.
2. **Missing outbound header-token and control-char validation in `fetchOAuthWithRedirects()` (`src/valdevra/auth.ts`):** `init.headers` only filtered `UNSAFE_AUTH_KEYS`, unlike `fetchProtocolWithRedirects()` (`src/valdevra/ai/protocols/security.ts`, hardened in `ADR-296`), which validates names against `HTTP_HEADER_TOKEN_RE` and rejects ASCII control characters and non-string values.
3. **Remaining raw `Object.defineProperty(` duplicates (`6` sites):** `auth.ts` (×3), `testHttp.ts` (×1), `workflow.ts` (×1), and `testing.ts` (×1 snapshot export).

In addition, the live documentation audit caught stale `ADR-280`/`ADR-285`/`ADR-292` headers in `VALDEVRA-PRO-REQUIREMENTS.md`, `VALDEVRA-COMPONENT-STATUS.md`, `VALDEVRA-ANALYTICS.md`, and the roadmap table/footer of `VALDEVRA-IMPLEMENTATION-STATUS.md`.

## Decision

1. **`src/valdevra/auth.ts`:**
   - Add an `ancestors = new WeakSet<object>()` cycle guard (with `try/finally` deletion for DAG reuse) to `sanitizeAuthValue()` throwing `Error('Auth payload contains circular reference')`.
   - Validate outbound `init.headers` entries in `fetchOAuthWithRedirects()` against `UNSAFE_AUTH_KEYS`, `CONTROL_CHAR_RE`, `HTTP_HEADER_TOKEN_RE`, and `typeof v === 'string'`.
   - Replace all `3` raw `Object.defineProperty(` calls with shared `setOwn` from `./runtimeInternals.ts`.
2. **`src/valdevra/testHttp.ts`:**
   - Add an `ancestors = new WeakSet<object>()` cycle guard (with `try/finally` deletion) to `sanitizeTestHttpJson()` throwing `RangeError('JSON payload contains circular reference')` and replace its raw `Object.defineProperty(` call with `setOwn`.
3. **`src/valdevra/openapi.ts`:**
   - Add `seen = new WeakSet<object>()` cycle detection (with `try/finally` deletion) to the generated standalone TypeScript client's `sanitizeJson()` method.
4. **`src/valdevra/workflow.ts` & `src/valdevra/testing.ts`:**
   - Replace raw `Object.defineProperty(` in `assignSafeStatePatch()` and snapshot `exportJson()` with shared `setOwn`.
5. **V8.0 Authoritative Doc Synchronization:**
   - Synchronize `VALDEVRA-ANALYTICS.md`, `VALDEVRA-COMPONENT-STATUS.md`, `VALDEVRA-PRO-REQUIREMENTS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-IMPLEMENTATION-STATUS.md` (including `ADR-286`–`ADR-299` summary rows and footer) to `ADR-299`.

## Verification

- Added regression test in `packages/server/src/server.test.ts` covering static zero-raw-`Object.defineProperty(` invariants in `auth.ts`/`testHttp.ts`/`workflow.ts`, `HTTP_HEADER_TOKEN_RE` + cycle-guard invariants, live `createJwtManager().sign()` circular rejection & shared-DAG acceptance, and generated OpenAPI client `WeakSet` cycle detection.
- Workspace suite grows from **`488`** to **`489`** tests (`460` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), **`290`** ADRs, and **`360`** Markdown docs.
