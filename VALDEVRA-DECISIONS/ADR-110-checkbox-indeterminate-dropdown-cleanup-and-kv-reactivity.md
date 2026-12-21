# ADR-110: Checkbox Reactive `indeterminate`, DropdownMenu Listener Safety & KeyValueEditor Reactivity

- **Status**: Accepted & Verified
- **Date**: 2026-12-21
- **Phase**: 108

## Context
A targeted audit of the less-recently-touched native UI controls in `@valdevra/core/view` and `@valdevra/core/ui` surfaced five correctness and lifecycle issues:
1. `Checkbox` accepted `indeterminate?: boolean | Signal<boolean>` but only synced `input.indeterminate` once during `onMount()`, so dynamic signal updates never reached the DOM.
2. `DropdownMenu` called `btn?.focus()` and `wrapperRef.current.contains(target)` without guarding headless/custom DOM hosts, and removed its `keydown` listener via `menuRef.current` inside cleanup rather than the element reference captured on mount.
3. `KeyValueEditor` captured `row.key`, `row.value`, and `idx + 1` statically inside keyed `<For>` rows, causing stale input values on external signal updates to existing row IDs and stale `aria-label` numbering after deletions.
4. `Checklist.toggleItem()` cloned state and invoked `onChange` even when triggered for a disabled or missing item.
5. `PasswordInput` did not guard `onInput` with `if (props.disabled) return;` for parity with the other native form controls.

## Decision
- **`Checkbox`** (`src/valdevra/viewComponents.ts`): Drive `inputRef.current.indeterminate` with `effect()` inside `onMount()` and register `onCleanup(stop)` so dynamic updates stay synchronized and stop cleanly on unmount.
- **`DropdownMenu`** (`src/valdevra/viewComponents.ts`): Use `btn?.focus?.()`, verify `typeof wrapperRef.current.contains === 'function'`, and capture `const menuEl = menuRef.current;` before attaching/detaching the `keydown` listener.
- **`KeyValueEditor`** (`src/valdevra/viewProComponents.ts`): Read `key`, `value`, and 1-based row position via reactive getters keyed by `row.id` so external signal replacements and row deletions stay visually and semantically accurate.
- **`Checklist`** (`src/valdevra/viewProComponents.ts`): Return early in `toggleItem()` when the target row is missing or disabled.
- **`PasswordInput`** (`src/valdevra/viewProComponents.ts`): Return early in `onInput` when `props.disabled` is true.

## Consequences
- All five controls remain strictly lightweight, zero-dependency, and within existing `@valdevra/core/view` and `@valdevra/core/ui` bundle budgets.
- Verified by `Phase 108` in `packages/core/src/core.test.ts` and the full release verification suite.
