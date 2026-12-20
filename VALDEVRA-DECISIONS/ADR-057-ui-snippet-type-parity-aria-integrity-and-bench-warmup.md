# ADR-057: UI Code Snippet Type Parity, Filtering ARIA Integrity & Benchmark Warmup Budgets

- **Status**: Accepted
- **Date**: 2026-12-20
- **Phase**: Phase 62
- **Categories**: Category 31 (Testing & Regression Coverage), Category 32 (TypeScript and Developer Experience), Category 33 (Accessibility), Category 34 (Performance Engineering), Category 36 (Documentation)

## Context

Full-stack codebase and live UI verification identified three framework DX, accessibility, and benchmark repeatability gaps:

1. **Overview Hero Endpoint Snippet Drift & Unverified UI Examples (`src/components/OverviewView.tsx`, `scripts/check-docs-examples.mjs`)**:
   - The `src/routes/orders.ts` tab in `OverviewView` imported `defineEndpoint` from `@valdevra/core` instead of `@valdevra/server`, used a non-existent `bodySchema` field instead of `requestSchema`, and omitted the required `summary` property.
   - `npm run docs:check` previously type-checked only fenced Markdown `ts`/`tsx` blocks, leaving interactive TypeScript snippets displayed inside Studio UI components unverified by `tsc`.
2. **Filtered Modules ARIA Integrity & `aria-activedescendant` Auditing (`src/components/ModulesView.tsx`, `src/valdevra/seoA11y.ts`)**:
   - When filtering `#modules-sidebar-filter` hid the currently active module tab button, `#module-active-panel` kept `aria-labelledby="module-nav-<activeModule>"` pointing to an unmounted DOM ID, while stale ref entries lingered in `moduleButtonRefs.current` and filter updates had no live region count feedback.
   - `auditAccessibilityHtml()` checked `aria-labelledby` and `aria-describedby` for dangling IDs (`A11Y_BROKEN_ARIA_REF`), but did not inspect `aria-activedescendant` references used by WAI-ARIA 1.2 comboboxes.
3. **JIT Warmup Stabilization & CI Budget Thresholds (`src/valdevra/benchmarks.ts`, `packages/types/src/index.ts`, `src/valdevra/cli.ts`, `src/components/BenchmarksView.tsx`, `server.ts`)**:
   - First-pass microbenchmarks in Browser Thread mode, `/api/valdevra/benchmarks`, and `valdevra bench` captured cold JIT timings without an explicit warmup option or programmatic suite-by-suite budget evaluation helper.

## Decision

1. **Align Overview Snippets & Type-Check UI Examples (`src/components/OverviewView.tsx`, `scripts/check-docs-examples.mjs`, `scripts/check-docs.test.mjs`)**:
   - Fix the `src/routes/orders.ts` example to import `defineEndpoint` from `@valdevra/server` with `summary` and `requestSchema`.
   - Add `extractOverviewCodeExamples()` and include `src/components/OverviewView.tsx` `.ts`/`.tsx` examples directly in `checkTypedExamples()` (`10` TypeScript examples checked on `npm run docs:check`, plus dedicated unit tests in `scripts/check-docs.test.mjs`).
2. **Harden Module Filtering ARIA & `aria-activedescendant` Diagnostics (`src/components/ModulesView.tsx`, `src/valdevra/seoA11y.ts`)**:
   - Replace the conditional `aria-labelledby` reference on `#module-active-panel` with unconditional `aria-label={`${activeModuleMeta.name} workbench`}`, trim `moduleButtonRefs.current.length = visibleModules.length`, and announce filtered module counts via an `sr-only` `role="status"` live region.
   - Extend `auditAccessibilityHtml()` (`@valdevra/core/seo`) to include `aria-activedescendant` in `A11Y_BROKEN_ARIA_REF` target resolution.
3. **Add Benchmark Warmup & Budget Evaluation (`src/valdevra/benchmarks.ts`, `packages/types/src/index.ts`, `src/valdevra/cli.ts`, `src/components/BenchmarksView.tsx`, `server.ts`)**:
   - Add `warmup?: boolean` to `BenchmarkRunOptions` / `BenchmarkSnapshot` (running bounded JIT pre-loops across signals, router, validator, middleware, native view SSR, and compiler suites), and export `evaluateBenchmarkBudgets()` + `BenchmarkBudgetThreshold` / `BenchmarkBudgetEvaluation`.
   - Wire `warmup: true` across `BenchmarksView.tsx`, `/api/valdevra/benchmarks` (opt-out via `?warmup=0`), and `valdevra bench --warmup`, reusing `evaluateBenchmarkBudgets()` for CLI `--budget-ms` enforcement.

## Consequences

- **Positive**: Studio UI code examples stay continuously verified by `tsc` alongside Markdown guides, filtering the 27 framework modules never introduces dangling ARIA references or stale keyboard refs, `auditAccessibilityHtml()` detects broken `aria-activedescendant` targets, and benchmark runs support JIT-warmed repeatability and structured budget checks with zero external runtime dependencies.
- **Verification**: Verified via `npm run docs:check` (`10/10` TS examples compiled cleanly, `7/7` docs tests), `npm test` (`52/52` root), `npm run test:workspaces` (`131/131` non-React + `7/7` React), `npm run release:dry-run`, and live headless Chromium inspection (`1440x900` & `390x844`).
