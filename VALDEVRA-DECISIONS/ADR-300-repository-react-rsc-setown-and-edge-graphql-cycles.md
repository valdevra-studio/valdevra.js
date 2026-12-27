# ADR-300: Repository/React/RSC `setOwn` Consolidation & `edgeHttp`/`graphql` `WeakSet` Cycle Guards

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `LIGHTWEIGHT`, `PERFORMANCE`, `SECURE`, `STABILITY`

## Context

Completing the repository-wide `setOwn` and `WeakSet` JSON cycle-guard pass under **Master Engineering Directive V8.0** following `ADR-296`–`ADR-299`, two remaining gaps existed outside `@valdevra/core` (zero impact on the `153,600 B` browser ESM gzip budget):

1. **Remaining enumerable raw `Object.defineProperty(` blocks (`10` sites):**
   - `src/valdevra/repository.ts` (×6 enumerable blocks across row merge, `select` projection, `groupBy` keys, aggregate output, and `checkAllHealth()`, while already importing `setOwn`; keeping its single non-enumerable `asyncSym` descriptor intact).
   - `src/valdevra/react.tsx` (×1 in `sanitizeSsrJson()`).
   - `src/valdevra/rscClient.tsx` (×3 in `sanitizeFlightJson()`, `unescapeFlightPropValue()`, and `cleanProps`).
2. **Missing `WeakSet` cycle guards in request-boundary sanitizers:**
   - `sanitizeParsedJson()` (`src/valdevra/edgeHttp.ts`) and `sanitizeGraphqlInput()` (`src/valdevra/graphql.ts`) relied solely on `depth > 32` instead of explicitly rejecting circular references (while preserving shared non-circular DAG references via `try/finally` deletion).

*(Note: `runtimeInternals.ts:sanitizeJsonTree()` is invoked exclusively on `JSON.parse()` outputs in `seoA11y.ts`, `router.ts`, and `data.ts`, so leaving it lean avoids unnecessary `@valdevra/core` gzip growth.)*

## Decision

1. **`src/valdevra/repository.ts`:** Replace all `6` remaining enumerable raw `Object.defineProperty(` calls with shared `setOwn` (retaining only the non-enumerable `asyncSym` descriptor).
2. **`src/valdevra/react.tsx` & `src/valdevra/rscClient.tsx`:** Import `setOwn` from `./runtimeInternals.ts` and replace all `4` raw `Object.defineProperty(` blocks.
3. **`src/valdevra/edgeHttp.ts` & `src/valdevra/graphql.ts`:** Add `seen: WeakSet<object> = new WeakSet()` cycle guards (with `try/finally` deletion) to `sanitizeParsedJson()` and `sanitizeGraphqlInput()`.

## Verification

- Added regression tests in `packages/react/src/react.test.tsx` (zero raw `Object.defineProperty(` in `react.tsx` and `rscClient.tsx`) and `packages/server/src/server.test.ts` (single non-enumerable `asyncSym` descriptor left in `repository.ts`, `WeakSet` cycle guards in `edgeHttp.ts` and `graphql.ts`, and live `createRepository` `insert`/`update`/`select`/`aggregate` verification).
- Workspace suite reaches **`491`** tests (`461` core/server/packages + `25` react + `5` unified `@valdevra/valdevra`), **`291`** ADRs, and **`361`** Markdown docs.
