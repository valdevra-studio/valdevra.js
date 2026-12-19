# ADR-043: WCAG Color Contrast Diagnostics, Preview Security Parity & Filtered Runtime Benchmarks

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-19
- **Phase**: Phase 48
- **Applies to**: `src/valdevra/seoA11y.ts`, `src/valdevra/benchmarks.ts`, `src/valdevra/cli.ts`, `packages/types/src/index.ts`, `src/components/{BenchmarksView,ProWorkbenches}.tsx`, `packages/{core,cli,react}/src/*.test*`, `src/valdevra/valdevra.test.ts`

## Context
Three accessibility-diagnostic, static-preview security, and runtime-benchmarking gaps remained after `ADR-042`:
1. **WCAG 2.1 Color Contrast & Focus/Link Diagnostics (`src/valdevra/seoA11y.ts`)**: `auditAccessibilityHtml()` checked landmark, image, heading, dialog, and table accessibility rules but lacked programmatic WCAG 2.1 contrast calculation (`1.4.3`), inline `color`/`background-color` contrast violation detection (`A11Y_LOW_CONTRAST`), visible `autofocus` keyboard-flow warnings (`A11Y_AUTOFOCUS`), and generic link-label checks (`A11Y_GENERIC_LINK_TEXT`).
2. **Preview Security Parity & Filtered Benchmark Budgets (`src/valdevra/benchmarks.ts`, `src/valdevra/cli.ts`, `packages/types/src/index.ts`)**: `valdevra preview` omitted `x-frame-options: SAMEORIGIN` and `cross-origin-opener-policy: same-origin` headers (plus `--smoke` verification of security headers), and `valdevra bench` / `runValdevraBenchmarks()` always executed all 10 suites without substring filtering (`--filter`) or CI latency regression budgets (`--budget-ms`).
3. **Interactive Studio Contrast Calculator & Benchmark Filtering (`src/components/{BenchmarksView,ProWorkbenches}.tsx`)**: `BenchmarksView` rendered all 10 suites with no live filter bar or empty-filter reset UX, and `StylesI18nSeoWorkbench` (`seo-a11y` tab) lacked a live foreground/background WCAG contrast calculator and preset contrast-failure loader.

## Decision
1. **Add Portable WCAG 2.1 Contrast Analysis (`src/valdevra/seoA11y.ts`)**:
   - Export `computeContrastRatio(foreground, background): number | null` supporting `#RGB`/`#RGBA`/`#RRGGBB`/`#RRGGBBAA`, comma/space `rgb()`/`rgba()`, named CSS colors, alpha-over-opaque compositing, and IEC 61966-2-1 relative luminance calculation.
   - Extend `auditAccessibilityHtml()` with `A11Y_LOW_CONTRAST` (error, WCAG `1.4.3`, `3.0:1` large vs `4.5:1` normal threshold), `A11Y_AUTOFOCUS` (warning, WCAG `2.4.3`), and `A11Y_GENERIC_LINK_TEXT` (warning, WCAG `2.4.4`).
2. **Add Filtered Benchmarks & Preview Security Parity (`benchmarks.ts`, `cli.ts`, `packages/types`)**:
   - Export `BenchmarkRunOptions` (`{ filter?: string }`) across `benchmarks.ts` and `@valdevra/types`; support case-insensitive substring matching (failing explicitly if a non-empty filter matches 0 suites).
   - Add `--filter <substr>` and `--budget-ms <maxMs>` to `valdevra bench` (`totalElapsedMs`, `budgetMs`, `budgetPassed`), and emit `x-frame-options: SAMEORIGIN` + `cross-origin-opener-policy: same-origin` in `valdevra preview` with `--smoke` security-header verification.
3. **Wire Interactive Filter & WCAG Contrast UI (`BenchmarksView.tsx`, `ProWorkbenches.tsx`)**:
   - Add `#bench-filter-input`, suite count indicator, active-filter empty state with `Reset Filter`, and filtered JSON export in `BenchmarksView`.
   - Add `#vwf-contrast-fg` / `#vwf-contrast-bg` live `computeContrastRatio()` readouts (`AA Normal (4.5:1)` / `AA Large (3.0:1)`) and `"Load Contrast Issue"` preset in `StylesI18nSeoWorkbench`.

## Consequences
- `@valdevra/core/seo` provides zero-dependency WCAG 2.1 contrast calculation (`34.73 KB` min / `10.92 KB` gz) and automated detection of low-contrast inline text, `autofocus`, and generic anchor text.
- `valdevra bench` supports targeted suite execution and CI elapsed-time budgets, and `valdevra preview` matches production static security headers.
