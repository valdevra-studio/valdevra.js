# ADR-095: Native Pro Form Controls (`Checkbox`, `RadioGroup`, `Select`) & WAI-ARIA 1.2 Tree Audit Expansion

- **Status**: Accepted
- **Date**: 2026-12-21
- **Phase**: Phase 93

## Context

With 18 opt-in native Pro UI components already exported from `@valdevra/core/view` (`81.89 KB` min / `28.04 KB` gz), the core suite still needed accessible native wrappers for the three foundational form controls (`Checkbox`, `RadioGroup`, and `Select`) and stronger static WAI-ARIA 1.2 enforcement inside `auditRenderTreeA11y()` matching those component contracts.

## Decision

1. **Append three zero-dependency native form controls to `src/valdevra/viewComponents.ts`** (re-exported strictly from `@valdevra/core/view`):
   - **`Checkbox`**: `<label for>` + native `<input type="checkbox">`, controlled/uncontrolled state, `description` linked via `aria-describedby`, `disabled` guard, and `indeterminate` DOM sync on mount.
   - **`RadioGroup`**: Semantic `<fieldset>` + `<legend>`, shared unique `name`, controlled/uncontrolled state, per-option `disabled`, and `description` via `aria-describedby`.
   - **`Select`**: `<label for>` + native `<select>`, optional `placeholder`, controlled/uncontrolled state, per-option `disabled`, and reactive `aria-invalid` / `aria-describedby` + `role="alert"` error association.
2. **Extend `auditRenderTreeA11y()` in `src/valdevra/viewInterop.ts`** with four WAI-ARIA 1.2 rules:
   - `COMBOBOX_MISSING_CONTROLS` (`role="combobox"` without `aria-controls`).
   - `PROGRESSBAR_MISSING_LABEL` (`role="progressbar"` without `aria-label` or `aria-labelledby`).
   - `SWITCH_MISSING_CHECKED` (`role="switch"` without `aria-checked`).
   - `LISTBOX_MISSING_LABEL` (`role="listbox"` without `aria-label` or `aria-labelledby`).
3. **Wire `Checkbox`, `RadioGroup`, and `Select` interactively** into the **`Inputs`** tab of `NativeViewWorkbench` (`src/components/ProWorkbenches.tsx`), updating the live `Alert` summary reactively.

## Consequences

- `@valdevra/core/view` now ships **21** opt-in native Pro UI components + **12-rule** `auditRenderTreeA11y()` in **`85.51 KB` min / `28.80 KB` gz** (still within the `90 KiB` min / `32 KiB` gz budgets).
- `@valdevra/core` root bundle remains unchanged (`458.02 KB` min / `146.02 KB` gz), with `0` external runtime dependencies across all 11 packages.
- All new controls and audit rules are covered by `packages/core/src/core.test.ts` (`Phase 93`) and headless Chromium verification (including dark mode check).
