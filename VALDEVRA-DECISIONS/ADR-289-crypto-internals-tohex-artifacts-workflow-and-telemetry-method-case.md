# ADR-289: Shared `cryptoInternals` (`toHex`, Base64url, Constant-Time Equality), Workflow `sanitizeFiniteInt` Reuse, and Telemetry Method Casing

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/{cryptoInternals,storage,cloudArtifacts,artifacts,workflow,telemetry}.ts`, `packages/{core,server}/src/*.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/{snapshots,analytics.test}.ts`, status & analytics docs

## Context

Following `ADR-288`, a targeted sweep of remaining cryptographic, workflow, and telemetry modules identified:

1. **Remaining duplicate crypto/encoding helpers (`src/valdevra/{storage,cloudArtifacts,artifacts}.ts`)**: `toHex()` was duplicated across `storage.ts` and `cloudArtifacts.ts`; `cloudArtifacts.ts` allocated a fresh `new TextEncoder()` instead of reusing `runtimeInternals.ts:utf8`; and `artifacts.ts` still carried local copies of `toBase64UrlBytes`, `fromBase64UrlBytes`, and `timingSafeEqual`.
2. **Duplicate integer sanitization (`src/valdevra/workflow.ts`)**: `normalizePositiveInt()` and `normalizeNonNegativeInt()` duplicated `runtimeInternals.ts:sanitizeFiniteInt()`.
3. **Uncased HTTP method in `tracingMiddleware` (`src/valdevra/telemetry.ts`)**: `tracingMiddleware()` emitted raw `ctx.req.method` into span names, `http.method`, and latency histogram keys, splitting metrics for lowercase HTTP methods.

## Decision

1. Export `toHex(bytes: Uint8Array): string` from internal `src/valdevra/cryptoInternals.ts` and reuse `cryptoInternals.ts` across `storage.ts`, `cloudArtifacts.ts`, and `artifacts.ts` (plus `runtimeInternals.ts:utf8` in `cloudArtifacts.ts`).
2. Delegate `normalizePositiveInt()` and `normalizeNonNegativeInt()` in `src/valdevra/workflow.ts` to `runtimeInternals.ts:sanitizeFiniteInt()`.
3. Hoist `const method = ctx.req.method.toUpperCase()` in `tracingMiddleware()` (`src/valdevra/telemetry.ts`) and reuse it for span names, `http.method`, and `metrics.observeLatency()`.
4. Added 2 regression tests (`packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`).

## Consequences

- Workspace tests advance from `474` to **`476`** (`448` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`).
- Total ADR count advances from `279` to **`280`** (`snap-0002-adr-289`, `350` verified Markdown files).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
