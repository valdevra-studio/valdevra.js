# ADR-105: MultiSelect Keyboard Navigation & Packed `@valdevra/core/ui` Subpath Parity

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 103

## Context
Following `ADR-104` (62 opt-in native UI components across `@valdevra/core/view` and `@valdevra/core/ui`), an audit of packaging checks, documentation, and WAI-ARIA 1.2 interaction patterns identified three concrete gaps:
1. `MultiSelect` handled `Escape` to close and restore trigger focus, but lacked `ArrowDown` / `ArrowUp` / `Home` / `End` keyboard navigation across enabled `role="option"` buttons inside its `role="listbox"`.
2. `scripts/verify-pack.mjs` tested 19 `@valdevra/core/*` subpaths as packed npm tarballs, omitting `@valdevra/core/ui` from the isolated consumer ESM smoke, browser `esbuild` metafile isolation loop, and Node 22+ CJS `createRequire()` interop check.
3. `packages/core/README.md`, `README.md`, `COMPATIBILITY.md`, `docs/CORE_SDK.md`, and `VALDEVRA-RENDERING-GAP-ANALYSIS.md` still reflected the pre-`./ui` 19-subpath / `ADR-091` baseline.

## Decision
1. **WAI-ARIA 1.2 listbox keyboard navigation in `MultiSelect`** (`src/valdevra/viewProComponents.ts`):
   - Add `getEnabledOptions()` and `focusOption()` helpers filtering out disabled and `aria-disabled="true"` options.
   - Open on `ArrowDown` / `ArrowUp` from a closed trigger (focusing first / last enabled option, with microtask fallback if the `Show` region flushes asynchronously).
   - Cycle cleanly on `ArrowDown`, `ArrowUp`, `Home`, and `End` when open, using `ev.target` with `document.activeElement` fallback for deterministic behavior across browsers and headless test DOMs.
2. **Complete 20-subpath packed tarball verification** (`scripts/verify-pack.mjs`):
   - Import and exercise `ProgressRing`, `MultiSelect`, `Checklist`, `StatusDot`, `JsonViewer`, `Sparkline`, and their pure helpers in the isolated consumer `smoke.ts`.
   - Include `'ui'` in the packed browser `esbuild` metafile check (confirming zero `node:*` / `react-dom` leaks), and tighten the companion text regex to `/['"\`]node:|react-dom/` so minified JS object keys (`{node:i,...}` from `TreeView`) do not trigger false positives while quoted specifiers and `metafile.outputs.imports` remain strictly blocked.
   - Verify `require('@valdevra/core/ui')` in the Node 22+ CJS `createRequire()` interop check.
3. **Documentation sync**:
   - Update `packages/core/README.md`, `README.md`, `COMPATIBILITY.md`, and `docs/CORE_SDK.md` from `19` to `20` modular `@valdevra/core` subpaths including `@valdevra/core/ui`.
   - Sync `VALDEVRA-RENDERING-GAP-ANALYSIS.md` through `ADR-105`.

## Consequences
- All 20 `@valdevra/core/*` modular subpaths are now verified end-to-end as real packed npm tarballs (TypeScript `NodeNext`, ESM runtime, browser `esbuild` metafile isolation, and CJS `createRequire()`).
- `MultiSelect` supports full WAI-ARIA 1.2 keyboard traversal across enabled listbox options while preserving `Escape` focus restoration.
- `@valdevra/core/view` remains untouched (`86.91 KB` min / `29.12 KB` gz) and `@valdevra/core/ui` measures `82.98 KB` min / `23.98 KB` gz (comfortably below the `90 KiB` min / `32 KiB` gz budget).
