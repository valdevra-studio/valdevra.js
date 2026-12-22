# ADR-146: UI `DropdownMenu` `ArrowUp` Focus, Headless `preventDefault`, `FilterChips` Deduplication, `PinInput` Overwrite, `Sparkline` Guard & `safeFormatJson` Built-Ins

- **Date**: 2026-12-22
- **Status**: Accepted
- **Related**: `ADR-101`, `ADR-102`, `ADR-120`, `ADR-121`, `ADR-145`

## Context

Auditing Valdevra's native WAI-ARIA 1.2 UI libraries (`src/valdevra/viewComponents.ts` and `src/valdevra/viewProComponents.ts`) identified six targeted interaction, resilience, and serialization defects:

1. **`DropdownMenu` trigger `ArrowUp` focus target**: Opening a closed menu with `ArrowUp` always focused the first enabled item instead of the last enabled item (WAI-ARIA 1.2 Menu Button pattern).
2. **Headless `preventDefault` assumptions**: `DropdownMenu`'s `MenuSurface` and `Combobox` keyboard handlers called `ev.preventDefault()` unconditionally, throwing on synthetic headless events lacking `preventDefault`.
3. **`FilterChips` duplicate selection entries**: `defaultSelected` and controlled `selected` arrays were not deduplicated, allowing duplicate values to falsely exhaust `maxSelected`.
4. **`PinInput` single-slot overwrite**: Typing a new digit into a filled slot (yielding a 2-character value containing `prevChar`) triggered paste distribution and clobbered the adjacent slot.
5. **`computeSparklineGeometry()` runtime guard**: Non-array runtime input caused `values.filter()` to throw instead of returning empty geometry.
6. **`safeFormatJson()` built-in serialization**: `RegExp`, `Error`, `Map`, and `Set` instances fell through to `Object.entries()`, collapsing to `{}`.

## Decision

1. Track `openFocusKey: 'Home' | 'End'` in `DropdownMenu`, set `'End'` when opened via `ArrowUp`, reset after mount/close, and pass it to `resolveNextEnabledIndex(items, -1, initialKey, 'vertical')`.
2. Switch `ev.preventDefault()` calls in `DropdownMenu` `MenuSurface` and `Combobox` keyboard handlers to optional chaining (`ev.preventDefault?.()`).
3. Deduplicate `FilterChips` `defaultSelected` and `getSelected()` results via `Array.from(new Set(...))`.
4. Detect single-character overwrite in `PinInput.setSlotChar()` (`filtered.length === 2 && prevChar && (filtered[0] === prevChar || filtered[1] === prevChar)`) before falling through to multi-character paste distribution.
5. Guard `computeSparklineGeometry()` with `Array.isArray(values) ? values : []`.
6. Serialize `RegExp`, `Error` (including recursive `cause`), `Map`, and `Set` explicitly in `safeFormatJson()`.

## Verification

- Added `Phase 141 (ADR-146)` regression test in `packages/core/src/core.test.ts`.
- Run focused `@valdevra/core` test, `compile_applet`, `lint_applet`, and full `npm run release:dry-run` (all 12 gates).
