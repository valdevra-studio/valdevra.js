# ADR-120: View Components Escape Isolation, Attribute Selector Escaping & Headless DOM Guards

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/viewComponents.ts`, `packages/core/src/core.test.ts` (Phase 117)

## Context

An audit of `src/valdevra/viewComponents.ts` identified four subtle enterprise-grade reliability defects:

1. **Incomplete CSS attribute selector escaping**: `Tabs` and `DropdownMenu` interpolated item IDs into `[data-vwf-tab-id="..."]` and `[data-vwf-menu-item="..."]` using only `replace(/"/g, '\\"')`, breaking on backslashes or control characters in item IDs.
2. **Nested overlay `Escape` leakage**: Pressing `Escape` inside an open `DropdownMenu` (surface or open trigger) or an open `Combobox` did not call `ev.stopPropagation?.()`, allowing parent overlays such as `Dialog` to close simultaneously.
3. **Unreachable `Tabs` keyboard focus**: When `defaultActiveId` or controlled `activeId` pointed to a disabled or nonexistent tab, no tab received `tabindex="0"`, making the `role="tablist"` unreachable via `Tab`.
4. **Unguarded headless DOM calls**: `Dialog` and `Combobox` invoked `.contains()` and `.focus()` without optional/function guards, causing crashes on minimal or headless DOM implementations.

## Decision

1. **Shared `escapeAttrSelector()` helper**: Uses `CSS.escape()` when available and falls back to escaping backslashes, double quotes, and ASCII control characters for safe quoted attribute selectors in both `Tabs` and `DropdownMenu`.
2. **Shared `containsSafe()` helper & optional `.focus?.()`**: Returns `true` when `container.contains` is absent so `Dialog`, `DropdownMenu`, and `Combobox` never throw or spuriously dismiss in minimal DOM environments. All `Dialog` focus transitions use optional chaining.
3. **Scoped `Escape` propagation**:
   - `DropdownMenu` stops propagation on `Escape` in `MenuSurface` and on the trigger when open.
   - `Combobox` calls `preventDefault?.()` and `stopPropagation?.()` on `Escape` **only when open**, preserving parent `Dialog` dismissal when the listbox is already closed.
4. **Roving `tabindex` fallback in `Tabs`**: Added `getTabStopId()` so that when the active ID is disabled or unmatched, the first enabled tab receives `tabindex="0"` (and no tab receives `0` if every tab is disabled).

## Verification

- Covered by `Phase 117 (ADR-120)` in `packages/core/src/core.test.ts`.
- Verified with full workspace build, strict typecheck, lint, declaration checks, full test suites, compatibility bundle budgets, packing check, app build, production server tests, docs/workflow checks, and strict CLI audits.
