# ADR-339: Analyzer, Deployers, Benchmarks, and Codegen Defensive Guards

**Status:** Accepted  
**Date:** `2026-12-28`  
**Scope:** `src/valdevra/analyzer.ts`, `src/valdevra/deployers.ts`, `src/valdevra/benchmarks.ts`, `src/valdevra/codegen.ts`, `packages/server/src/server.test.ts`

## Context

Under **VALDEVRA.JS Master Engineering Directive V8.0**, a live audit of modules untouched by recent `ADR-300`–`ADR-338` hardening passes identified concrete malformed-input, bypass, and memory-safety defects (all outside `@valdevra/core`, zero browser bundle impact):

1. `src/valdevra/analyzer.ts`: `analyzeBundle()` assumed `modules` was an array of valid `{ name: string, code: string, imports: string[] }` objects and `entryModuleName` was a string, throwing `TypeError` on malformed inputs; `getValdevraDefaultBundleReport(null)` threw when reading options.
2. `src/valdevra/deployers.ts`: `sanitizeDeploySlug()` / `sanitizeDeployValue()` / `sanitizeHealthPath()` coerced arbitrary objects via `String(...)` (risking throwing `toString()` or array slugs); `sanitizeDeployPort(true)` coerced booleans to port `1`; `options.compatibilityDate` did not reject untrimmed control characters before `.trim()`; `generateDeployBundle()` / `createDeploymentPlan()` did not guard `options` or `options.config` against `null`/non-object/array values.
3. `src/valdevra/benchmarks.ts`: `evaluateBenchmarkBudgets()` silently skipped non-finite/negative `elapsedMs` values when `maxTotalElapsedMs` was set without `maxSuiteElapsedMs`, and did not guard `results`, item entries, `budgets`, or `budgets.minOpsPerSec` against non-array/null/array shapes; `runValdevraBenchmarks(null)` threw reading `options.filter`.
4. `src/valdevra/codegen.ts`: `normalizeUniqueFields()`, enum/permission/locale/dependency list handlers did not guard non-array inputs or non-string entries, and `sampleValueForField()` called `base.padEnd(minLen, 'x')` unboundedly for huge `field.min` values (risking OOM during scaffolding).

## Decision

1. In `src/valdevra/analyzer.ts`, validate `entryModuleName`, `Array.isArray(modules)`, non-null/non-array module entries, string `name`/`code`, string-only `imports`, and non-null/non-array `options`.
2. In `src/valdevra/deployers.ts`, require `typeof === 'string'` for slugs, deploy values, and health paths; require `typeof === 'number'` for ports; check `CONTROL_CHAR_RE` on `options.compatibilityDate` before `.trim()`; reject non-object/array `options` with `TypeError` and safely guard `options.config`.
3. In `src/valdevra/benchmarks.ts`, guard `results`, items, `budgets`, and `minOpsPerSec`, guard `runValdevraBenchmarks(options)`, and fail closed with an `elapsedMs` violation when `maxTotalElapsedMs` is configured without `maxSuiteElapsedMs` and an entry reports non-finite or negative `elapsedMs`.
4. In `src/valdevra/codegen.ts`, filter array inputs (`fields`, `enumValues`, `permissions`, `locales`, `dependencies`) strictly to valid entries with safe defaults, and clamp `sampleValueForField()` string `minLen` padding to `1024`. Intentional standalone template regexes and `__proto__` ownership invariants asserted by `packages/core/src/core.test.ts` remain untouched.
5. Add one regression test to `packages/server/src/server.test.ts` covering all four modules (`562` workspace tests, `330` ADRs, `400` Markdown docs).
6. Refresh `VALDEVRA-PRO-MATURITY-REPORT.md` and `src/valdevra/analytics/snapshots.ts` (plus `analytics.test.ts`, `scripts/test-production-server.mjs`, and `VALDEVRA-ANALYTICS.md`) from `ADR-326` / `317` ADRs / `546` tests to `ADR-339` / `330` ADRs / `562` tests — fixing a drift caught by `npm run test` — and sync `VALDEVRA-IMPLEMENTATION-STATUS.md` and `VALDEVRA-COMPATIBILITY.md`, preserving honest `PRO-4` (`89.3%`) readiness and open external gates (including `repository.url` reconciliation between `valdevra/valdevra.js` and `valdevra-studio/valdevra.js`).

## Consequences

- Malformed runtime inputs fail closed cleanly without crashing, polluting records, bypassing `maxTotalElapsedMs` budgets, or allocating gigabyte sample strings.
- Zero bytes added to `@valdevra/core` or `@valdevra/valdevra` browser ESM bundles.
- All external/manual gates (`0 P0`, `5 P1`, `3 P2`) and `gitAvailable: false` / `pnpm` absence remain accurately reported.
