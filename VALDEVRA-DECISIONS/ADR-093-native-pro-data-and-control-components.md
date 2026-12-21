# ADR-093: Native Pro Data & Control Components on `@valdevra/core/view`

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: Phase 91

## Context

Phase 90 (`ADR-092`) introduced the first wave of opt-in zero-dependency native Pro UI components (`VisuallyHidden`, `LiveRegion`, `VirtualList`, `Tabs`, `Accordion`, `Dialog`, and `createToastStore()`/`ToastRegion`) exported strictly from `@valdevra/core/view` so `@valdevra/core`'s root bundle stays within its `460 KiB` budget. Production applications also need accessible native controls for toggling state, progress reporting, navigation trails, windowed pagination, sortable tabular data, and keyboard-navigable action menus without introducing third-party UI dependencies.

## Decision

Append six native, zero-dependency, WAI-ARIA 1.2 compliant components (plus `computePaginationRange()`) to `src/valdevra/viewComponents.ts`, re-exported only from `@valdevra/core/view`:

1. **`Switch`**: `role="switch"` with reactive `aria-checked`, controlled (`Signal<boolean>` / boolean) and uncontrolled (`defaultChecked`) modes, `checkedClassName`/`uncheckedClassName` state separation to avoid utility collisions, and `disabled` guards.
2. **`ProgressBar`**: `role="progressbar"` with finite `min`/`max` clamping, `NaN` safety, `indeterminate` mode (omitting `aria-valuenow`), and optional `aria-valuetext`.
3. **`Breadcrumb`**: `<nav aria-label="Breadcrumb">` ordered list landmark with `aria-current="page"` on the final item and URL sanitization inherited from `view.ts`.
4. **`computePaginationRange()` & `Pagination`**: Pure windowing helper handling finite clamping, sibling counts, and `'ellipsis'` markers, rendered inside `<nav aria-label="Pagination">` with reactive `aria-current="page"` and disabled Prev/Next guards.
5. **`DataTable<T>`**: Generic typed sortable table with `<caption>`/`aria-label`, `<th scope="col">`, reactive `aria-sort="ascending|descending|none"`, `Object.prototype.hasOwnProperty` safe property access, keyed `<For<T>>` reconciliation, and empty fallback.
6. **`DropdownMenu`**: WAI-ARIA 1.2 menu button (`aria-haspopup="menu"`, `aria-expanded`, `aria-controls`) with Arrow/Home/End keyboard navigation skipping disabled items, Escape and outside-click dismissal, and focus restoration to the trigger.

The `Pro Components` preset inside `NativeViewWorkbench` (`src/components/ProWorkbenches.tsx`) adds a fourth **`Data & Controls`** tab showcasing all six components wired interactively to signals.

## Consequences

- `@valdevra/core` root browser ESM bundle remains unchanged (`458.02 KB` min / `146.02 KB` gz).
- `@valdevra/core/view` browser ESM bundle remains well under budget (`<= 90 KiB` min / `32 KiB` gz) with all 13 opt-in native Pro UI components.
- Zero external runtime dependencies are added across all 11 `@valdevra/*` packages.
- All six components and `computePaginationRange()` are covered by `packages/core/src/core.test.ts` (`Phase 91`, `67/67` passing), `auditRenderTreeA11y()`, and live headless Chromium verification.
