# ADR-182: UI `DataTable` Infinity-Safe Sorting & Headless DOM Event Listener Guards

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/viewComponents.ts`, `src/valdevra/viewProComponents.ts`

## Context
During the `ADR-182` audit of Valdevra's opt-in native UI component modules (`@valdevra/core/view` and `@valdevra/core/ui`), two subtle runtime stability defects were identified:
1. **`DataTable` numeric comparator (`viewComponents.ts`)**: `va - vb` produces `NaN` when both values are `Infinity` or both are `-Infinity`, breaking deterministic ordering when extreme numeric values appear in sortable columns.
2. **Headless global listener & timer guards (`viewComponents.ts`, `viewProComponents.ts`)**: Unlike `Popover` (which checks `typeof document.addEventListener === 'function'`), `Dialog`, `DropdownMenu`, `Combobox`, and `MultiSelect` invoked `document.addEventListener` / `removeEventListener` unconditionally whenever `typeof document !== 'undefined'`, `SplitPane` invoked `window.addEventListener` / `removeEventListener` unconditionally when `typeof window !== 'undefined'`, and `Dialog` / `DropdownMenu` invoked `window.setTimeout` / `window.clearTimeout` without checking function presence, throwing `TypeError` in minimal headless DOM hosts. `DropdownMenu` also called `menuEl?.addEventListener`/`removeEventListener` without optional invocation.

## Decision
1. In `DataTable`, compute numeric comparison as `cmp = va === vb ? 0 : va - vb;` so equal `Infinity` and `-Infinity` entries compare deterministically as `0`.
2. Guard `document.addEventListener` / `removeEventListener` in `Dialog`, `DropdownMenu`, `Combobox`, and `MultiSelect`, guard `menuEl?.addEventListener?.` / `menuEl?.removeEventListener?.` in `DropdownMenu`, guard `window.setTimeout` / `window.clearTimeout?.` in `Dialog` and `DropdownMenu`, and guard `window.addEventListener` / `removeEventListener` in `SplitPane` so minimal headless hosts mount, interact, and unmount cleanly without throwing.

## Verification
- Added `Phase 165` regression tests in `packages/core/src/core.test.ts` covering deterministic `DataTable` sorting with `Infinity`, `-Infinity`, and `NaN` in both `asc` and `desc`, plus mounting/unmounting `Dialog`, `DropdownMenu`, `Combobox`, `MultiSelect`, and `SplitPane` against minimal `document`/`window` stubs without event listener APIs.
