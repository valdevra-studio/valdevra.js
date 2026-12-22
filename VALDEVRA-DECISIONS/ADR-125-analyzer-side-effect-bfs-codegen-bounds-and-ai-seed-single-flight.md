# ADR-125: Analyzer Side-Effect Transitive Reachability, Codegen Bounds/Escaping & AI Seed Single-Flight

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/analyzer.ts`, `src/valdevra/codegen.ts`, `src/valdevra/aiServerRuntime.ts`, `packages/server/src/server.test.ts`, `src/valdevra/aiServerRuntime.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`

## Context

An audit of the bundle analyzer, scaffolding code generator, and live server AI runtime surfaced three concrete bugs (all outside `@valdevra/core` browser bundles, preserving zero bundle overhead on core budgets):

1. **`analyzeBundle()` dropped transitive imports of `sideEffects: true` modules**: Side-effectful modules were added to `reachable` *after* the BFS queue drained, causing their imported dependencies to be falsely reported as `deadModules` and omitted from `totalMinifiedBytes`/`totalGzipEstimateBytes`.
2. **`codegen.ts` non-finite validator bounds, `max`-violating sample data, enum type drift, and unescaped import paths/locales**: `fieldToValidatorExpression()` emitted `.min(NaN)`/`.max(Infinity)`, `sampleValueForField()` ignored `max` bounds on strings and numbers, `generateFormScaffold()` emitted `string` instead of enum literal unions and hardcoded `'valdevra-app'` for enum tests, `generateI18nScaffold()` interpolated unescaped `defaultLocale` in its test assertion, and custom import paths were not passed through `escapeSingleQuoted()`.
3. **`createServerAiPlatform()` `ensureSeeded()` cold-start race**: Setting `seeded = true` before awaiting `memory.addEntry()` allowed concurrent callers to observe unseeded memory and prevented retry if seeding rejected.

## Decision

1. Seed `sideEffects: true` modules into the BFS reachability queue in `analyzeBundle()` before traversal.
2. Guard validator bounds with `Number.isFinite()`, clamp generated sample strings/numbers to `[min, max]`, escape all custom import paths and `defaultLocale`, and emit accurate enum union types and sample values in `generateFormScaffold()`.
3. Use a single-flight `seedPromise` that resets on rejection in `createServerAiPlatform().ensureSeeded()`.

## Verification

- Covered by `ADR-125` regression tests in `packages/server/src/server.test.ts` and `src/valdevra/aiServerRuntime.test.ts`.
- Verified via workspace test suites, compatibility bundle checks, docs/workflow checks, strict CLI audits, `pack:check`, and `compile_applet` + `lint_applet`.
