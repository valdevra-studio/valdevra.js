# ADR-117: Controlled-State Deduplication, Nested Overlay Escape Scoping & Essential UI Showcase

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/viewComponents.ts`, `src/valdevra/viewProComponents.ts`, `src/components/ProWorkbenches.tsx`, `packages/core/src/core.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`

## Context

Following `ADR-116`, `@valdevra/core/ui` grew close to its `90 KiB` (`92160 B`) minified browser ESM budget (`88.96 KB min` / `26.05 KB gz`). Auditing the native UI component suite also identified four concrete gaps:

1. **Nested overlay `Escape` propagation**: `DropdownMenu`, `Combobox` (when open), and `MultiSelect` (when open) did not call `ev.stopPropagation?.()` on `Escape`, allowing nested popovers/menus inside a `Dialog` to unintentionally dismiss the enclosing modal.
2. **Headless DOM safety & Tab-out dismissal**: `Combobox`'s outside-click handler lacked a `typeof wrapRef.current.contains === 'function'` guard, and `MultiSelect` stayed open when focus moved outside via `Tab`.
3. **Keyboard & styling parity**: `PinInput` lacked `Home`/`End` slot focus jumps, and `ConfirmDialog` did not forward `headerClassName`, `bodyClassName`, or `closeButtonClassName` to `Dialog`.
4. **Interactive workbench parity**: `ProWorkbenches.tsx` still displayed `components: 62` in its `JsonViewer` manifest and did not showcase the five `ADR-116` components (`SkipLink`, `Spinner`, `TimeAgo`, `ScrollArea`, `ConfirmDialog`).

## Decision

1. Add a private `createControlled<T>()` helper (with `isStr`, `isNum`, `isArr` guards) inside `src/valdevra/viewProComponents.ts` and refactor `Textarea`, `Slider`, `NumberInput`, `TagInput`, `Rating`, `CommandList`, `PinInput`, and `MultiSelect` onto it without changing public exports or runtime semantics.
2. Scope `Escape` with `ev.stopPropagation?.()` in `DropdownMenu`, open `Combobox`, and open `MultiSelect`.
3. Guard `wrapRef.current.contains` in `Combobox` and close `MultiSelect` on `focusout` when `relatedTarget` moves outside `rootRef.current`.
4. Add `Home`/`End` focus jumps in `PinInput` and forward `headerClassName`, `bodyClassName`, and `closeButtonClassName` from `ConfirmDialog` to `Dialog`.
5. Update `ProWorkbenches.tsx` (`UI Kit` tab) to showcase `SkipLink`, `Spinner`, `TimeAgo`, `ScrollArea`, and `ConfirmDialog` interactively and update the manifest component count to `67`.
6. Add Phase 114 regression tests in `packages/core/src/core.test.ts` covering all fixes.

## Consequences

- Reclaims minified bundle headroom in `@valdevra/core/ui` while preserving zero runtime dependencies and strict TypeScript typing.
- Nested interactive overlays inside modal dialogs close cleanly one layer at a time on `Escape`, and keyboard Tab-out closes `MultiSelect`.
- The `UI Kit` workbench showcases all five `ADR-116` utilities end-to-end.
