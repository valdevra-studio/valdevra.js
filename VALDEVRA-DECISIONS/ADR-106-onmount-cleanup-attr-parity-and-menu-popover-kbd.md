# ADR-106: `onMount()` Cleanup Scope, Canonical HTML Attribute Parity, and Menu/Popover Keyboard Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 104

## Context
A targeted runtime and accessibility audit of the native rendering engine (`src/valdevra/view.ts`), core components (`src/valdevra/viewComponents.ts`), and enterprise UI kit (`src/valdevra/viewProComponents.ts`) identified four real bugs:

1. **Silent `onCleanup()` leak inside `onMount()`**: In `src/valdevra/view.ts` (`runComponent`), `componentFrameStack.pop()` ran before executing `frame.mountCallbacks`. As a result, calling `onCleanup(fn)` inside `onMount(() => { ... onCleanup(fn); })`—used by `Popover`, `MultiSelect`, and standard user components—saw an empty frame stack and silently dropped cleanup callbacks, leaking global `document` event listeners across mount/unmount cycles.
2. **Non-canonical camelCase HTML attributes & missing `readOnly` property sync**: Both SSR (`collectElementAttrs`) and DOM (`bindElementProps`) only mapped `className -> class` and `htmlFor -> for`. Props such as `tabIndex`, `readOnly`, `maxLength`, `colSpan`, `autoComplete`, and `inputMode` were emitted in camelCase during SSR, and `el.readOnly` was not synchronized when `readonly` toggled reactively.
3. **`resolveNextEnabledIndex(-1, ...)` backward wrap & `DropdownMenu` keyboard gaps**: Calling `resolveNextEnabledIndex(items, -1, 'ArrowUp', 'vertical')` jumped to `len - 2` instead of the last enabled item `len - 1`. In `DropdownMenu`, `Math.max(0, items.findIndex(...))` skipped item `0` when no item was focused, and the closed trigger button did not respond to `ArrowDown`/`ArrowUp` (or `Escape` when open).
4. **Over-broad `Popover` `Escape` handler**: `Popover`'s `document` `keydown` handler closed itself and called `stopPropagation()` on `Escape` even when `document.activeElement` was inside an unrelated element outside the popover (such as a sibling `Dialog`).

## Decision
1. **Restore active component frame during `onMount()`** (`src/valdevra/view.ts`): Push `frame` onto `componentFrameStack` around the `frame.mountCallbacks` loop with `try/finally` pop so both returned disposers and nested `onCleanup()` calls reliably execute on unmount or mount rollback.
2. **Canonical HTML attribute normalization & `readOnly` property sync** (`src/valdevra/view.ts`): Add compact `HTML_ATTR_ALIASES` lookup and `normalizeAttrName(rawKey)` used identically in SSR and DOM paths, and sync `el.readOnly` boolean property when `attrName === 'readonly'`.
3. **Fix `resolveNextEnabledIndex` & `DropdownMenu` keyboard support** (`src/valdevra/viewComponents.ts`): Start at `0` (forward) or `len - 1` (backward) when `currentIndex < 0`, remove `Math.max(0, ...)` clamping in `MenuSurface`, and add `ArrowDown`/`ArrowUp`/`Escape` handling on the `DropdownMenu` trigger button.
4. **Scope `Popover` `Escape` handling to focus ownership** (`src/valdevra/viewProComponents.ts`): Ignore `Escape` (without calling `stopPropagation()`) when `document.activeElement` is a real element outside `rootRef.current`.

## Consequences
- `Popover`, `MultiSelect`, and user components that call `onCleanup()` inside `onMount()` now detach all listeners cleanly on unmount.
- SSR and DOM attribute output match canonical lowercase HTML (`tabindex`, `readonly`, `maxlength`, `colspan`, `autocomplete`, `inputmode`) with reactive `el.readOnly` sync.
- `DropdownMenu` and `Popover` follow WAI-ARIA 1.2 keyboard and focus-scoping expectations.
- Verified with `Phase 104` regression tests in `packages/core/src/core.test.ts` and the full release gate (`compile_applet`, `lint_applet`, and `npm run release:dry-run`).
