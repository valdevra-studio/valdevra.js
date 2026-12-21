# ADR-100: Keyboard Shortcuts, Banner, Avatar Group, Code Block & Tree View on `@valdevra/core/ui`

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 98

## Context
Following `ADR-099`, `@valdevra/core/ui` had `33.95 KB` minified / `15.13 KB` gzipped headroom below its `90 KiB` / `32 KiB` browser ESM budget. Five high-utility enterprise UI components remained absent from the zero-dependency native UI kit: inline keyboard shortcut badges, page-level dismissible announcement banners, stacked avatar groups with overflow indicators, XSS-safe copyable code blocks, and hierarchical WAI-ARIA 1.2 tree views.

## Decision
Add five zero-dependency, WAI-ARIA 1.2 native components and one pure tree-flattening helper to `src/valdevra/viewProComponents.ts` (exported exclusively on `@valdevra/core/ui`, reaching **47 total** opt-in native Pro UI components while keeping `@valdevra/core/view` unchanged):
1. `Kbd` (semantic `<kbd>` shortcut display supporting string `"Ctrl+K"` and array `['⌘', 'K']` inputs).
2. `Banner` (page-level announcement bar mapping `warning`/`danger` to `role="alert"` and `info`/`success` to `role="status"`, with controlled/uncontrolled dismissal).
3. `AvatarGroup` (reuses `Avatar` inside `role="group"`, clamps visible count with finite `max`, and exposes accessible `+N more members` overflow label).
4. `CodeBlock` (semantic `<figure>`/`<pre><code>` plain-text XSS-safe viewer with optional filename/language header, non-interactive line numbers, and embedded `CopyButton`).
5. `flattenVisibleTreeNodes()` + `TreeView` (WAI-ARIA 1.2 `role="tree"` / `role="treeitem"` with `aria-level`, `aria-setsize`, `aria-posinset`, `aria-expanded`, `aria-selected`, roving `tabIndex`, and `Arrow`/`Home`/`End`/`Enter`/`Space` navigation).

Showcase all five interactively inside a fifth `Card` separated by `Separator` on the `UI Kit` tab of `NativeViewWorkbench` (`Pro Components` preset), preserving the single-row 6-tab desktop strip and mobile responsiveness.

## Verification
- Bundle sizes measured via `esbuild` (`platform: 'browser'`, `minify: true`):
  - `@valdevra/core/view`: `87,558 B` (`85.51 KB`) min / `29,491 B` (`28.80 KB`) gz (unchanged).
  - `@valdevra/core/ui`: `62,896 B` (`61.42 KB`) min / `18,903 B` (`18.46 KB`) gz (`28.58 KB` min / `13.54 KB` gz headroom).
- Verified via `packages/core/src/core.test.ts` Phase 98, strict TypeScript/linting, compatibility/docs checks, CLI doctor (`15/15`), and headless Chromium desktop (`1280×800`, light/dark) and mobile (`390×844`) checks.
