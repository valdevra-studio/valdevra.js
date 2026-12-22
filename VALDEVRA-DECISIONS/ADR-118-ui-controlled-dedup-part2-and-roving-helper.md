# ADR-118: Controlled-State Deduplication (Part 2), Shared Roving/Source Helpers & SearchField Escape Scoping

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/viewProComponents.ts`, `src/components/ProWorkbenches.tsx`, `packages/core/src/core.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `docs/rendering/RENDERING-PRIMITIVES.md`

## Context

Following `ADR-117` (`@valdevra/core/ui` at `90,742 B` min / `88.62 KB`, leaving only `1,418 B` below the `90 KiB` / `92,160 B` browser ESM budget), an audit of `src/valdevra/viewProComponents.ts` identified remaining duplicated patterns:

1. Ten more controlled-state components still inlined `isReadableSignal` getter/setter boilerplate (`SplitPane`, `SegmentedControl`, `PasswordInput`, `Banner`, `TreeView`, `FilterChips` with its own redundant `isSelSignal`, `ColorSwatchPicker`, `ToggleButton`, `SearchField`, `KeyValueEditor`, and `Checklist`).
2. Five read-only reactive prop readers duplicated inline `typeof src === 'object' && src !== null && 'get' in src` checks (`CopyButton`, `MeterBar`, `Sparkline`, `SearchField.resultCount`, `ProgressRing`, and `JsonViewer`).
3. Three roving-focus widgets duplicated identical `findNextEnabled(list, start, dir)` loops (`CommandList`, `SegmentedControl`, and `ColorSwatchPicker`).
4. `SearchField` called `preventDefault()` on `Escape` when clearing a non-empty query but did not call `stopPropagation()`, allowing `Escape` to simultaneously dismiss an enclosing `Dialog` or `Popover`.

## Decision

1. Added private (non-exported, preventing leakage through `packages/core/src/ui.ts` `export *`) helpers in `src/valdevra/viewProComponents.ts`:
   - `isBool` predicate alongside `isStr`/`isNum`/`isArr`.
   - `readSource<T>(src)` unifying static value, accessor function, and signal reads.
   - `findNextEnabled(list, start, dir)` unifying disabled-skipping circular roving navigation.
2. Refactored `SplitPane`, `SegmentedControl`, `PasswordInput`, `Banner`, `TreeView`, `FilterChips` (dropping redundant `isSelSignal`), `ColorSwatchPicker`, `ToggleButton`, `SearchField`, `KeyValueEditor`, and `Checklist` onto `createControlled<T>()`.
3. Refactored `CopyButton`, `MeterBar`, `Sparkline`, `SearchField` (`resultCount`), `ProgressRing`, and `JsonViewer` onto `readSource()`.
4. Reused `findNextEnabled()` across `CommandList`, `SegmentedControl`, and `ColorSwatchPicker`.
5. Scoped `SearchField`'s `Escape` key handler with `ev.stopPropagation?.()` when clearing a non-empty query (continuing to bubble when empty so enclosing overlays close on the second press).
6. Added **Phase 115** regression tests in `packages/core/src/core.test.ts` and synced `ProWorkbenches.tsx` `UI Kit` banner/meter readout (`86.4 KB / 90 KB`).

## Verification & Impact

- **`@valdevra/core/ui` browser ESM bundle**: **`88,487 B` (`86.41 KB min / 25.70 KB gz`)** — **`-2,255 B` (`-2.20 KB` min / `-0.40 KB` gz)** saved versus `ADR-117` (`90,742 B`), increasing headroom under the `90 KiB` cap from `1,418 B` to **`3,673 B`**.
- Zero public API changes; zero external dependencies; zero internal helper leaks.
