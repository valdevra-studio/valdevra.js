# ADR-097: Workflow, Numeric & Multi-Tag Enterprise Components on `@valdevra/core/ui`

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 95

## Context
Following `ADR-096`, the tree-shakeable `@valdevra/core/ui` subpath left `54.71 KB` minified / `20.51 KB` gzipped headroom below its `90 KiB` / `32 KiB` browser ESM budget. Five core enterprise workflow and input primitives were still missing from the native zero-dependency Pro UI library: visual/semantic dividers, single-panel disclosures, numeric steppers, multi-value tag inputs, and multi-step progress steppers.

## Decision
Add five zero-dependency, WAI-ARIA 1.2 native components and two pure helpers to `src/valdevra/viewProComponents.ts` (exported exclusively on `@valdevra/core/ui`, bringing total opt-in native Pro UI components to **32**):
1. `Separator` (`role="separator"` + `aria-orientation`, or decorative `role="none"` + `aria-hidden="true"`).
2. `Collapsible` (controlled/uncontrolled single-panel disclosure with `aria-expanded`/`aria-controls`).
3. `clampNumberInputValue()` + `NumberInput` (accessible numeric stepper with increment/decrement buttons, finite bounds/step clamping, and `ArrowUp`/`ArrowDown`/`Home`/`End` keyboard handling).
4. `normalizeTag()` + `TagInput` (multi-value chip input with `Enter`/comma commit, `Backspace` remove-last, case-insensitive deduplication, `maxTags` limit, and per-tag `aria-label="Remove <tag>"` buttons).
5. `Stepper` (`<nav>`/`<ol>` workflow indicator with `aria-current="step"`, separated completed/active/upcoming state classes, and optional click navigation respecting `disabled`).

Showcase all five interactively inside a second `Card` separated by `Separator` on the `UI Kit` tab of `NativeViewWorkbench` (`Pro Components` preset), preserving the 6-tab single-row desktop strip.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core/view`: `87,558 B` (`85.51 KB`) min / `29,501 B` (`28.81 KB`) gz (unchanged).
  - `@valdevra/core/ui`: `41,381 B` (`40.41 KB`) min / `13,023 B` (`12.72 KB`) gz (`49.59 KB` min headroom).
- Verified via `packages/core/src/core.test.ts` Phase 95 (`71/71`), headless Chromium desktop (light/dark) and mobile (`390×844`), and the full split release gate.
