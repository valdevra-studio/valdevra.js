# ADR-094: Native Pro Alert, Skeleton, Tooltip, Drawer & Combobox Components

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: Phase 92

## Context

Following Phase 90 (`ADR-092`) and Phase 91 (`ADR-093`), `@valdevra/core/view` shipped 13 opt-in zero-dependency native Pro UI components while keeping `@valdevra/core`'s root bundle untouched. To cover the remaining core application UI workflows—inline dismissible status banners, loading skeletons, accessible hover/focus hints, slide-over drawers, and searchable combobox selects—we need five more compact native primitives within the `90 KiB` min / `32 KiB` gz `@valdevra/core/view` budget.

## Decision

Append five zero-dependency, WAI-ARIA 1.2 aligned components (plus `filterComboboxOptions()`) to `src/valdevra/viewComponents.ts`, re-exported solely from `@valdevra/core/view`:

1. **`Alert`**: Dismissible banner using `role="alert"`/`aria-live="assertive"` for `warning`/`error` tones and `role="status"`/`aria-live="polite"` for `info`/`success`, with `onDismiss` callback.
2. **`Skeleton`**: Accessible `role="status"` / `aria-busy="true"` loading placeholder with `<VisuallyHidden>` status text and bounded line count (`1..20`).
3. **`Tooltip`**: Hint bubble linked via `aria-describedby` and `useId()`, triggered by pointer enter/leave, focus in/out, and `Escape`, with clamped reveal delay and `onCleanup()` timer clearing.
4. **`Drawer`**: Thin slide-over wrapper delegating portal mounting, modal scroll lock, focus trapping, Escape/backdrop dismissal, focus restoration, and optional `ssrInline` to `Dialog`, adding `side` (`data-side="left|right|top|bottom"`).
5. **`filterComboboxOptions()` & `Combobox`**: Pure literal case-insensitive substring filter (immune to regex injection) paired with a WAI-ARIA 1.2 searchable single-select combobox (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`, Arrow/Home/End/Enter/Escape navigation skipping disabled options, outside-click dismissal, empty fallback, and separated active/inactive option classes).

The `Pro Components` preset inside `NativeViewWorkbench` (`src/components/ProWorkbenches.tsx`) organizes all live interactive controls cleanly across five single-row tabs (`Overlays`, `Accordion`, `Virtual (1k)`, `Data`, `Inputs`).

## Consequences

- `@valdevra/core/view` now ships **18** opt-in native Pro UI components in **`81.89 KB` min / `28.04 KB` gz** (well under the `90 KiB` min / `32 KiB` gz budgets).
- `@valdevra/core` root bundle remains unchanged (`458.02 KB` min / `146.02 KB` gz), with `0` external runtime dependencies across all 11 packages.
- All five components and `filterComboboxOptions()` are covered by `packages/core/src/core.test.ts` (`Phase 92`), `auditRenderTreeA11y()`, and live headless Chromium verification.
