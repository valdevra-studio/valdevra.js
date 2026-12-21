# ADR-108: TreeView & Tabs Disabled-Node Keyboard Safety

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 106

## Context
A keyboard accessibility audit of `TreeView` (`src/valdevra/viewProComponents.ts`) and `Tabs` (`src/valdevra/viewComponents.ts`) identified three edge cases with disabled items:

1. **`TreeView` keyboard traversal stalled on disabled nodes**: `ArrowDown`, `ArrowUp`, `ArrowRight` (into expanded children), `ArrowLeft` (to parent), `Home`, and `End` attempted to focus disabled `<button disabled>` items, breaking keyboard navigation. `Enter`/`Space` also toggled expansion on disabled items, and the initial roving `tabIndex="0"` fallback selected `visible[0]` even when disabled.
2. **`Tabs` `currentIdx` clamping skipped tab `0`**: `Math.max(0, items.findIndex(...))` turned `-1` into `0` when no tab matched `activeId`, causing `ArrowRight` to skip the first enabled tab.
3. **`Tabs` click guard**: `onClick` did not return early when `item.disabled` was `true` (e.g., synthetic click dispatch in tests or programmatic `.click()`).

## Decision
1. Add `findEnabledIndex(start, step)` in `TreeView` `onKeyDown`, guard `Enter`/`Space`/`ArrowLeft`/`ArrowRight` expansion and parent-focus transitions against disabled nodes, and update `getFocusId()` to fall back to the first enabled visible node.
2. Remove `Math.max(0, ...)` from `Tabs` `onKeyDown` so `resolveNextEnabledIndex` starts from `0` (forward) or `len - 1` (backward) when no active tab matches, and guard `Tabs` `onClick` against disabled tabs.

## Consequences
- `TreeView` roving tabindex and arrow/Home/End navigation smoothly skip disabled nodes and never mutate disabled items via `Enter`/`Space`.
- `Tabs` keyboard navigation and click handling handle unmatched active IDs and disabled tabs consistently.
- Verified with `Phase 106` regression tests in `packages/core/src/core.test.ts` and the full release gate (`compile_applet`, `lint_applet`, and `npm run release:dry-run`).
