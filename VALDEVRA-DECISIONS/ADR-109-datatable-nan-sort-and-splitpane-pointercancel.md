# ADR-109: DataTable NaN-Safe Numeric Sort & SplitPane `pointercancel` Cleanup

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: 107

## Context
A final targeted check of remaining data and pointer-driven components in `src/valdevra/viewComponents.ts` and `src/valdevra/viewProComponents.ts` found two edge cases:

1. **`DataTable` `NaN` comparator instability**: When sorting a numeric column containing `NaN` values, `va - vb` returned `NaN`, violating comparator transitivity and producing inconsistent ordering across ascending/descending sorts.
2. **`SplitPane` `pointercancel` listener leak**: On touch devices, a browser gesture interruption fires `pointercancel` instead of `pointerup`. Because `SplitPane` only listened for `pointerup`, cancelled drags left `pointermove` and `pointerup` attached on `window`.

## Decision
1. Handle `Number.isNaN(va)` and `Number.isNaN(vb)` explicitly in `DataTable`'s numeric comparator, keeping `NaN` values deterministically sorted at the end regardless of sort direction.
2. Subscribe and unsubscribe `pointercancel` alongside `pointerup` in `SplitPane.handlePointerDown()`.

## Consequences
- `DataTable` numeric sorting stays total-ordered and deterministic even with missing/`NaN` metrics.
- `SplitPane` detaches all window drag listeners cleanly when mobile touch gestures are cancelled.
- Verified with `Phase 107` regression tests in `packages/core/src/core.test.ts` and the full release gate (`compile_applet`, `lint_applet`, and `npm run release:dry-run`).
