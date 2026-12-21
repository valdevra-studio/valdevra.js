# ADR-096: Tree-Shakeable `@valdevra/core/ui` Subpath & Six Enterprise Pro Components

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 94

## Context
After `ADR-095`, `@valdevra/core/view` bundled the full native rendering engine, SSR/streaming/hydration runtime, custom-element interop, diagnostics, static A11y tree auditor, and 21 opt-in UI components — reaching `87,558 B` (`85.51 KB`) minified / `29,501 B` (`28.81 KB`) gzipped, leaving only `4,602 B` below its `90 KiB` browser ESM budget.

Section 2.2 of the Master Rendering Engine Specification explicitly requires keeping optional UI functionality separable and tree-shakeable so applications only ship the rendering and component layers they actually import.

## Decision
1. Introduce a dedicated optional subpath **`@valdevra/core/ui`** (`packages/core/src/ui.ts`, exported as `"./ui"` in `packages/core/package.json`) with `splitting: true` chunk sharing and its own `90 KiB` minified / `32 KiB` gzipped browser ESM budget enforced in `scripts/test-compatibility.mjs`.
   - Zero breaking changes: `@valdevra/core/view` retains all 21 existing components untouched.
   - `@valdevra/core/ui` re-exports all 21 existing components plus 6 new enterprise components (27 total opt-in native Pro UI components).
2. Add `src/valdevra/viewProComponents.ts` containing zero-dependency, WAI-ARIA 1.2 components and pure helpers:
   - `Badge` (inline status/counter indicator with optional decorative dot)
   - `Card` (semantic surface container with optional header/footer slots)
   - `computeAvatarInitials()` + `Avatar` (safe image URL guard rejecting `javascript:`, `vbscript:`, `data:image/svg+xml`, protocol-relative `//`, and control chars; initials fallback + presence status indicator)
   - `Textarea` (`<label for>`, controlled/uncontrolled signals, `maxLength` clamping, live character count, `description`, and `role="alert"` error association)
   - `clampSliderValue()` + `Slider` (`<input type="range">` with step-snapped finite bounds clamping, `<output for>`, and `aria-valuetext`)
   - `Popover` (click-triggered disclosure overlay with `aria-expanded`, `aria-controls`, `aria-haspopup`, outside-click dismissal, and `Escape` focus restoration)
3. Wire all 6 new components interactively into a new **`UI Kit`** tab inside `NativeViewWorkbench` (`Pro Components` preset), keeping all 6 tabs on a single desktop row.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core/view`: `87,558 B` (`85.51 KB`) min / `29,501 B` (`28.81 KB`) gz (unchanged).
  - `@valdevra/core/ui`: `36,138 B` (`35.29 KB`) min / `11,766 B` (`11.49 KB`) gz (`54.71 KB` min headroom).
- Covered by `packages/core/src/core.test.ts` Phase 94 importing directly from `./ui.ts`, plus headless Chromium desktop (light/dark) and mobile verification, `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, strict audits, `doctor`, and `pack:check`.
