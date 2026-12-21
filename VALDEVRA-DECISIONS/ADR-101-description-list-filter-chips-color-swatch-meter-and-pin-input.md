# ADR-101: Description List, Filter Chips, Color Swatch Picker, Meter Bar & PIN Input on `@valdevra/core/ui`

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 99

## Context
Following `ADR-100`, `@valdevra/core/ui` had `28.58 KB` minified / `13.54 KB` gzipped headroom below its `90 KiB` / `32 KiB` browser ESM budget. Five widely used enterprise form and display controls remained absent from the zero-dependency native UI kit: semantic key-value description lists, multi-select filter chips, validated color swatch pickers, quota/utilization meter bars, and multi-slot OTP/PIN inputs.

## Decision
Add five zero-dependency, WAI-ARIA 1.2 native components and two pure helpers to `src/valdevra/viewProComponents.ts` (exported exclusively on `@valdevra/core/ui`, passing 50+ with **52 total** opt-in native Pro UI components while keeping `@valdevra/core/view` unchanged):
1. `DescriptionList` (semantic `<dl>`/`<dt>`/`<dd>` metadata grid with `columns: 1 | 2 | 3`).
2. `FilterChips` (multi-select toggle chip group using per-chip reactive `aria-pressed`, finite `maxSelected` cap, and preserved button DOM identity).
3. `ColorSwatchPicker` (`role="radiogroup"` swatch selector rejecting unsafe CSS color strings via strict hex/rgb/hsl allowlist, with `Arrow`/`Home`/`End` keyboard navigation).
4. `clampBarPercent()` + `MeterBar` (accessible quota/utilization bar using `role="progressbar"`, `aria-valuenow`, and formatted `aria-valuetext`).
5. `normalizePinCode()` + `PinInput` (multi-slot numeric/alphanumeric OTP input with auto-advance, `Backspace` retreat, Arrow navigation, paste distribution, and `onComplete` callback).

Showcase all five interactively inside a sixth `Card` separated by `Separator` on the `UI Kit` tab of `NativeViewWorkbench` (`Pro Components` preset), preserving the single-row 6-tab desktop strip and mobile responsiveness.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core/view`: `87,558 B` (`85.51 KB`) min / `29,491 B` (`28.80 KB`) gz (unchanged).
  - `@valdevra/core/ui`: `69,341 B` (`67.72 KB`) min / `20,175 B` (`19.70 KB`) gz (`22.28 KB` min / `12.30 KB` gz headroom).
- Verified via `packages/core/src/core.test.ts` Phase 99, strict TypeScript/linting, compatibility/docs checks, CLI doctor (`15/15`), and headless Chromium desktop (`1280×800`, light/dark) and mobile (`390×844`) checks.
