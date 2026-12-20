# ADR-061: View Interop Edge-Case Hardening & Live Native Rendering Workbench Presets

- **Date**: 2026-12-20
- **Status**: Accepted & Verified
- **Related TDR**: `TDR-063`

## Context
Following Phase 65 (`ADR-060`), three concrete gaps remained in the newly added rendering interop module (`src/valdevra/viewInterop.ts`) and Studio's interactive `NativeViewWorkbench` (`src/components/ProWorkbenches.tsx`):
1. `runViewTransition()` invoked `options.onError` twice when the update callback threw inside `document.startViewTransition()` (once in the inner callback `catch` and again when `finished` rejected).
2. `defineCustomElement()` did not filter prototype-polluting names (`__proto__`, `constructor`, `prototype`, empty strings) from `observedAttributes`, did not normalize invalid `shadow` mode values, and assumed `document` existed when calling `attachShadow()`.
3. `NativeViewWorkbench` only showcased the four original presets (`counter`, `list`, `boundary`, `context`) and polled `setDomStats()` unconditionally every `120 ms` even when counters had not changed; it did not interactively showcase live SVG `createElementNS()` rendering, `computeVirtualWindow()`, `inspectRenderTree()`, `runViewTransition()`, or `createRenderDiagnosticsSession()`.

## Decision
1. **Harden `src/valdevra/viewInterop.ts`**:
   - Add an `errorReported` latch (`reportError()`) in `runViewTransition()` so `onError` fires at most once per failed transition.
   - Filter unsafe/empty attribute names from `observedAttributes`, normalize `shadowMode` to `'open' | 'closed' | false`, and guard `doc` before creating Shadow DOM elements in `#ensureMountTarget()`.
2. **Extend `NativeViewWorkbench` (`src/components/ProWorkbenches.tsx`)**:
   - Import `computeVirtualWindow`/`inspectRenderTree` from `../valdevra/view` and `createRenderDiagnosticsSession`/`runViewTransition` from `../valdevra/viewInterop` (leaving `@valdevra/core` root bundle size untouched).
   - Add **`SVG & Virtual Window`** (native `<svg>` sparkline + 10,000-row range-driven `computeVirtualWindow()`) and **`Tree & Diagnostics`** (`inspectRenderTree()` JSON + live `runViewTransition()` + bounded `createRenderDiagnosticsSession()`).
   - Deduplicate `setDomStats()` updates using a serialized stat key so React does not re-render when counters are idle.

## Consequences
- Eliminates duplicate error callbacks, unsafe custom-element attribute names, and missing-document crashes with zero external dependencies and zero `@valdevra/core` root bundle growth.
- Gives engineers an interactive Studio sandbox covering every Phase 64–65 rendering engine capability alongside the existing SSR, keyed `<For>`, `ErrorBoundary`, and context demos.
