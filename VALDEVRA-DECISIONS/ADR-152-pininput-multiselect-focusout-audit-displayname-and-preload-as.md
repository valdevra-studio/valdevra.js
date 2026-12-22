# ADR-152: PinInput Keyboard/Completion Guards, MultiSelect Focus-Out Close, A11y `displayName` Parity & Preload `as` Allowlist

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/viewProComponents.ts`, `src/valdevra/viewInterop.ts`, `packages/core/src/core.test.ts` (Phase 147)

## Context
Auditing `viewProComponents.ts` and `viewInterop.ts` following `ADR-151` uncovered four real correctness and parity gaps (including items from the pre-merge `ADR-117` notes that were absent on the current branch):
1. `PinInput.setCode()` lacked an internal `props.disabled` guard, fired `onComplete` even when `next === prev`, and omitted `Home`/`End` slot focus jumps.
2. `MultiSelect` remained open when keyboard focus moved outside via `Tab` (`focusout`), and its option `onClick` handler did not check `props.disabled`.
3. `auditRenderTreeA11y()` used `node.type.name` instead of `node.type.displayName || node.type.name || 'Component'`, diverging from `resolveRootName()` and `inspectRenderTree()`.
4. `dedupeRenderResources()` accepted any alphabetic `rel="preload"` `as` value (`/^[a-z]+$/`) instead of standard W3C preload destinations, and duplicated `aria-label`/`aria-labelledby` checks across 7 WAI-ARIA rules.

## Decision
1. In `PinInput` (`src/valdevra/viewProComponents.ts`), return early when `props.disabled` inside `setCode()`, require `next !== prev` before calling `onComplete()`, and handle `Home`/`End` jumps to the first/last input slot.
2. In `MultiSelect`, close the listbox on `focusout` when `relatedTarget` moves outside `rootRef.current` (guarded by `typeof contains === 'function'`), and check `if (props.disabled || opt.disabled) return;` inside option `onClick`.
3. Reuse `readSource()` in `CopyButton.resolveText()` to reclaim bytes under the `@valdevra/core/ui` budget.
4. In `src/valdevra/viewInterop.ts`, switch `auditRenderTreeA11y()` component path formatting to `node.type.displayName || node.type.name || 'Component'`, extract shared `hasAriaLabel(props)` across all 7 ARIA name checks, and restrict `rel="preload"` `as` in `dedupeRenderResources()` to `ALLOWED_PRELOAD_AS` (`script`, `style`, `font`, `image`, `fetch`, `audio`, `video`, `document`, `worker`, `track`).

## Verification & Bundle Impact
- Added **Phase 147** regression test in `packages/core/src/core.test.ts`.
- Measured browser ESM minified sizes after edits:
  - `packages/core/src/index.ts`: `469,376 B` (`458.38 KB min / 148.61 KB gz`, `1,664 B` under `460 KiB`)
  - `packages/core/src/view.ts`: `91,785 B` (`89.63 KB min / 30.78 KB gz`, down `102 B`; `375 B` under `90 KiB`)
  - `packages/core/src/ui.ts`: `91,871 B` (`89.72 KB min / 26.36 KB gz`, `289 B` under `90 KiB`)
