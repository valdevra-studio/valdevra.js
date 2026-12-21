# ADR-098: Workspace Utility, Searchable Command & Split-Pane Components on `@valdevra/core/ui`

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 96

## Context
Following `ADR-097`, `@valdevra/core/ui` had `49.59 KB` minified / `19.28 KB` gzipped headroom below its `90 KiB` / `32 KiB` browser ESM budget. Five high-frequency enterprise workspace primitives remained missing from the native zero-dependency Pro UI library: semantic empty/zero-data states, clipboard copy buttons with live status and cleanup, keyboard-accessible rating inputs, searchable command listboxes, and resizable split-pane layouts.

## Decision
Add five zero-dependency, WAI-ARIA 1.2 native components and three pure helpers to `src/valdevra/viewProComponents.ts` (exported exclusively on `@valdevra/core/ui`, bringing total opt-in native Pro UI components to **37**):
1. `EmptyState` (semantic zero-data view with optional `role="status"`/`aria-live="polite"`, icon, heading tag, description, and action slot).
2. `CopyButton` (clipboard API integration with bounded finite `resetMs`, polite live status, error callback handling, and `onCleanup()` timer teardown).
3. `clampRatingValue()` + `Rating` (`role="radiogroup"` with per-star `role="radio"`, `aria-checked`, `Arrow`/`Home`/`End` keyboard navigation, and `readOnly`/`disabled` guards).
4. `filterCommandItems()` + `CommandList` (`role="combobox"` + `role="listbox"` with `aria-activedescendant`, disabled-item skipping, `Arrow`/`Home`/`End`/`Enter` selection, and empty state fallback).
5. `clampSplitRatio()` + `SplitPane` (horizontal/vertical two-pane layout with `role="separator"`, `aria-valuenow`/`aria-valuemin`/`aria-valuemax`, keyboard resizing, and `onCleanup()` pointer-listener teardown).

Showcase all five interactively inside a third `Card` separated by `Separator` on the `UI Kit` tab of `NativeViewWorkbench` (`Pro Components` preset), preserving the 6-tab single-row desktop strip and mobile responsiveness.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core/view`: `87,558 B` (`85.51 KB`) min / `29,501 B` (`28.81 KB`) gz (unchanged).
  - `@valdevra/core/ui`: `49,186 B` (`48.03 KB`) min / `15,193 B` (`14.84 KB`) gz (`41.97 KB` min / `17.16 KB` gz headroom).
- Verified via `packages/core/src/core.test.ts` Phase 96, strict TypeScript/linting, compatibility/docs checks, and headless Chromium desktop (`1280×800`, light/dark) and mobile (`390×844`) checks.
