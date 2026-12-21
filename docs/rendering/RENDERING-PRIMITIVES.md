# Rendering Primitives

Built-in structural primitives in `@valdevra/core/view` work identically across SSR (`renderViewToString` / `renderViewToStream`), client mounting (`mountView`), and hydration (`hydrateView`).

## Conditional & Dynamic Rendering
- `Show({ when, fallback?, children })`: evaluates static or accessor conditions reactively; accepts render callbacks `(value) => ViewChild` for narrowed truthy values.
- `Dynamic({ component, props?, fallback?, children? })`: swaps intrinsic tags or component references reactively.

## Keyed List Reconciliation (`For`)
- `For({ each, keyFn?, fallback?, children })`: tracks items by stable keys (with duplicate-key disambiguation) and updates DOM order using Longest Increasing Subsequence (`computeLisIndexSet`, `O(n log n)` moves) while reusing surviving DOM nodes and disposing removed item scopes.
- Renders `fallback` when the source array is empty.
- `inspectRenderTree()` warns when `<For>` omits `keyFn`.

## Portals & Windowing
- `Portal({ target, children?, ssrFallback? })`: mounts children into an external DOM target on the client (disposing cleanly on unmount) and renders `ssrFallback` during SSR/streaming.
- `computeVirtualWindow({ itemCount, scrollTop, viewportHeight, itemHeight, overscan? })`: pure fixed- and variable-height visible-range calculator with clamped non-finite inputs, returning `{ startIndex, endIndex, offsetTop, offsetBottom, totalHeight, visibleCount }`.

## Native Pro UI Components (Opt-In `@valdevra/core/view`)
Exported exclusively from `@valdevra/core/view` (keeping `@valdevra/core` root lightweight), zero external runtime dependencies, and WAI-ARIA 1.2 aligned (`src/valdevra/viewComponents.ts`):
- **Accessibility & Feedback**: `VisuallyHidden`, `LiveRegion` (`polite`/`assertive`), `createToastStore()` + `ToastRegion` (bounded eviction, clamped timers, `dispose()`), `Alert` (dismissible `status`/`alert` tones), `Skeleton` (`aria-busy="true"`, bounded lines), `Tooltip` (`aria-describedby`, hover/focus/Escape, clamped delay).
- **Layout, Disclosure & Overlays**: `VirtualList<T>` (keyed `<For>` + `computeVirtualWindow`), `Tabs` + `resolveNextEnabledIndex()` (roving tabindex, `keepMounted`, separated active/inactive classes), `Accordion` (single & `multiple`), `Dialog` (`<Portal>` with lazy target resolution, focus trap, Escape/backdrop close, focus restore, optional `ssrInline`), `Drawer` (slide-over `side` wrapper on `Dialog`).
- **Controls, Navigation & Data**: `Switch` (`role="switch"`, controlled/uncontrolled, indicator dot classes), `ProgressBar` (clamped finite bounds & `indeterminate`), `Breadcrumb` (`<nav>` + `aria-current="page"`), `computePaginationRange()` + `Pagination` (windowed ellipsis, separated active/inactive classes), `DataTable<T>` (sortable `aria-sort`, `<th scope="col">`, own-property reads, empty fallback), `DropdownMenu` (menu-button Arrow/Home/End/Escape + outside-click + focus restore), `filterComboboxOptions()` + `Combobox` (searchable WAI-ARIA 1.2 single-select with `aria-activedescendant`).
- **Accessible Form Controls**: `Checkbox` (`<label for>`, `aria-describedby`, `indeterminate`), `RadioGroup` (`<fieldset>`/`<legend>`, shared `name`), `Select` (`<label for>`, placeholder, `aria-invalid`/`role="alert"` error link).

## Enterprise UI Kit Subpath (`@valdevra/core/ui`)
To keep `@valdevra/core/view` well under its `90 KiB` browser ESM budget (`85.51 KB` min / `28.81 KB` gz), `@valdevra/core/ui` provides a tree-shakeable optional subpath (`40.41 KB` min / `12.72 KB` gz standalone; shares the `view.ts` chunk when code-split) that re-exports all 21 components above plus 11 additional zero-dependency WAI-ARIA 1.2 components (`src/valdevra/viewProComponents.ts`, **32 total opt-in Pro UI components**):
- **Surfaces & Identity**: `Badge` (`neutral`/`info`/`success`/`warning`/`danger`, optional `dot`), `Card` (semantic `section`/`article`/`div` with header/footer slots), `computeAvatarInitials()` + `Avatar` (safe image URL guard rejecting `javascript:`, `vbscript:`, `data:image/svg+xml`, and `//`, initials fallback, presence status), `Separator` (`horizontal`/`vertical`, semantic or decorative).
- **Rich Inputs, Workflow & Disclosure**: `Textarea` (`<label for>`, `maxLength` clamping, live count, `aria-describedby`, `role="alert"` error), `clampSliderValue()` + `Slider` (finite step-snapped range input, `<output for>`, `aria-valuetext`), `clampNumberInputValue()` + `NumberInput` (stepper buttons + `ArrowUp`/`ArrowDown`/`Home`/`End`), `normalizeTag()` + `TagInput` (`Enter`/comma commit, dedupe, `Backspace` pop, `maxTags`), `Popover` (`aria-expanded`/`aria-controls`/`aria-haspopup`, outside-click & `Escape` focus restoration), `Collapsible` (single-panel disclosure), `Stepper` (`aria-current="step"`, separated state classes).

See also: [Reactive Rendering](./REACTIVE-RENDERING.md) and [Rendering Performance](./RENDERING-PERFORMANCE.md).
