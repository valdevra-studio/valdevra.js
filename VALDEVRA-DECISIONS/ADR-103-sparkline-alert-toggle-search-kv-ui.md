# ADR-103: Sparkline, InlineAlert, ToggleButton, SearchField & KeyValueEditor on `@valdevra/core/ui`

## Status
Accepted (`VERIFIED`)

## Context
Following `ADR-102`, `@valdevra/core/view` sits at `86.76 KB` min / `29.06 KB` gz (`3.24 KB` min / `2.94 KB` gz headroom below the `90 KiB` / `32 KiB` browser ESM budget), while `@valdevra/core/ui` retains generous headroom (`67.78 KB` min / `19.75 KB` gz). Adding five common application-workbench primitives — trend sparkline, inline validation alert, pressed toggle button, search landmark field, and dynamic key-value editor — inside `src/valdevra/viewProComponents.ts` expands the opt-in UI kit from 52 to **57** zero-dependency WAI-ARIA 1.2 components without adding a single byte to `@valdevra/core` root or `@valdevra/core/view`.

## Decision
Add five native components and two pure helpers to `src/valdevra/viewProComponents.ts` (re-exported via `packages/core/src/ui.ts`):
- `computeSparklineGeometry()` + `Sparkline`: pure SVG polyline/area renderer filtering non-finite values, reusing `SAFE_CSS_COLOR_RE` stroke allowlisting (fallback `#2563eb`), and exposing a reactive `role="img"` summary `aria-label`.
- `InlineAlert`: compact inline callout using `role="status"` (`info`/`success`) or `role="alert"` (`warning`/`danger`) with optional action callback.
- `ToggleButton`: controlled/uncontrolled `aria-pressed` action toggle with distinct pressed/unpressed labels and classes.
- `SearchField`: `role="search"` landmark input with `Escape`-to-clear, clear button restoring focus, and optional live match counter (`role="status"`).
- `findDuplicateKeys()` + `KeyValueEditor`: keyed `<For>` dynamic key-value editor with case-insensitive duplicate-key `role="alert"` warnings, row removal, and `maxRows` gating.

Also update the UI Kit showcase banner copy from stale `ADR-100` / `47` to `ADR-103` / `57`, sync the `MeterBar` value to `74.3 KB`, and fix a core `src/valdevra/view.ts` bug discovered during live Chromium verification where `withRestoredContexts()` restored `contextStack` but not `namespaceStack` during asynchronous reactive updates (`Show`, `For`, `Suspense`, `ErrorBoundary`, dynamic accessors, and hydration inside `<svg>`/`<math>`).

## Consequences
- `@valdevra/core` root: `469,304 B` (`458.30 KB`) min / `149,567 B` (`146.06 KB`) gz (`+202 B` for reactive SVG/MathML namespace fix).
- `@valdevra/core/view`: `88,992 B` (`86.91 KB`) min / `29,819 B` (`29.12 KB`) gz (`+150 B`; `3.09 KB` min / `2.88 KB` gz headroom below `90 KiB` / `32 KiB`).
- `@valdevra/core/ui`: `76,015 B` (`74.23 KB`) min / `22,004 B` (`21.49 KB`) gz (`15.77 KB` min / `10.51 KB` gz headroom below `90 KiB` / `32 KiB`).
- Zero external runtime dependencies added.
