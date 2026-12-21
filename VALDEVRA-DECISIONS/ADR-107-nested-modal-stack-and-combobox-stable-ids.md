# ADR-107: Nested Modal Stack, Reference-Counted Scroll Lock & Filtered Listbox Active-Item Parity

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 105

## Context
A follow-up WAI-ARIA 1.2 interaction audit across `src/valdevra/viewComponents.ts` and `src/valdevra/viewProComponents.ts` found three subtle real bugs:

1. **Nested `Dialog` `Escape`/focus-trap & `body.style.overflow` race**: Every open modal `Dialog` attached a capture-phase `document` `keydown` listener unconditionally. When Dialog B opened on top of Dialog A, pressing `Escape` fired Dialog A's listener first, closing the background modal instead of the top modal. Closing stacked modals out of order also left `document.body.style.overflow = 'hidden'` permanently.
2. **Stale `Combobox` `aria-activedescendant` and active highlight after filtering**: `Combobox` keyed `<For>` option DOM nodes by `opt.value`, yet computed each option button's `id` and active CSS class using the initially captured render index `idx`. Filtering `['alpha', 'beta']` down to `['beta']` kept `'beta'` with `id="...-opt-1"` while `aria-activedescendant` pointed to `...-opt-0` and `activeIdx.get() === idx` evaluated to `false`.
3. **Stale `CommandList` highlight index after typing a new query**: `CommandList` did not reset `activeIndex` to `0` inside `onInput`, so narrowing a list after navigating downward left the highlight clamped to the end of the filtered results instead of the top match.

## Decision
1. **Top-of-stack modal ownership & ref-counted scroll lock** (`src/valdevra/viewComponents.ts`): Add `activeModalStack: symbol[]`, `bodyOverflowLockCount`, and `savedBodyOverflow`. Only the topmost open modal handles `Escape` and `Tab` focus-trapping, and `document.body.style.overflow` is locked on `0 -> 1` and restored on `1 -> 0` regardless of close order.
2. **Value-stable option DOM IDs & active comparison** (`src/valdevra/viewComponents.ts`): Assign stable option IDs per `opt.value` via `optionIdByValue` so `id` and `aria-activedescendant` stay synchronized across filtering, and match `getFiltered()[activeIdx.get()]?.value === opt.value` inside `className`.
3. **Reset `activeIndex` on filter input** (`src/valdevra/viewProComponents.ts`): Call `activeIndex.set(0)` inside `CommandList`'s `onInput`.

## Consequences
- Nested modal dialogs dismiss strictly in LIFO order and never strand `document.body.style.overflow = 'hidden'`.
- `Combobox` `aria-activedescendant` references and active option classes stay accurate after arbitrary filtering and reordering.
- `CommandList` highlights the top enabled result immediately when the query changes.
- Verified by `Phase 105` regression tests in `packages/core/src/core.test.ts` and the full release gate (`compile_applet`, `lint_applet`, and `npm run release:dry-run`).
