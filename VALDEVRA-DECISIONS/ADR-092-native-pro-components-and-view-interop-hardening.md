# ADR-092: Native Pro UI Components & View Interop A11y / Resource Hint Hardening

- **Date**: 2026-12-21
- **Status**: Accepted
- **Scope**: `src/valdevra/viewComponents.ts`, `src/valdevra/viewInterop.ts`, `packages/core/src/view.ts`, `src/components/ProWorkbenches.tsx`, `packages/core/src/core.test.ts`, `packages/react/src/react.test.tsx`

## Context

Following the rendering engine and framework hardening completed through `ADR-091`, `@valdevra/core/view` provided all low-level primitives (`h`, `For`, `Show`, `Portal`, `Suspense`, `ErrorBoundary`, `computeVirtualWindow`, `createRenderer`, `auditRenderTreeA11y`, `dedupeRenderResources`, `renderResourceHintTags`, `defineCustomElement`, `runViewTransition`), but lacked reusable, accessible, zero-dependency Pro UI components built directly on Valdevra's own rendering core. Additionally, inspecting `viewInterop.ts` identified two minor security/accessibility parity gaps:

1. `auditRenderTreeA11y()` did not yet flag unnamed `role="dialog"`/`role="alertdialog"` or `role="tabpanel"` elements.
2. `dedupeRenderResources()` / `renderResourceHintTags()` allowed `rel="preload"` without a valid `as` attribute, allowed whitespace inside `href`, and emitted unvalidated `integrity` / control-character `media` attribute values.

## Decision

1. **Native Pro UI Component Primitives (`src/valdevra/viewComponents.ts`, exported only from `@valdevra/core/view`)**:
   - Keep `@valdevra/core` root barrel untouched (`458.02 KB` minified) so opt-in UI components carry zero cost for root consumers (`@valdevra/core/view` measures `70.3 KB` minified / `24.6 KB` gzip, well under the `90 KiB` / `32 KiB` budgets).
   - Add `VisuallyHidden`, `LiveRegion`, `VirtualList<T>` (backed by `computeVirtualWindow()` and keyed `<For>`), `Tabs` + `resolveNextEnabledIndex()` (WAI-ARIA 1.2 roving tabindex, Arrow/Home/End navigation, vertical/horizontal orientations, `keepMounted`), `Accordion` (single & multi disclosure), `Dialog` (`<Portal>` modal/non-modal with Escape close, backdrop dismissal, Tab/Shift+Tab focus wraparound, focus restoration, and opt-in `ssrInline` via `Portal.ssrFallback`), and `createToastStore()` + `ToastRegion` (bounded eviction, clamped 32-bit timers, `status`/`alert` live roles, clean disposal).
2. **View Interop Hardening (`src/valdevra/viewInterop.ts`)**:
   - Extend `auditRenderTreeA11y()` with `DIALOG_MISSING_NAME` and `TABPANEL_MISSING_NAME` rules.
   - Tighten `isSafeHintHref()` to reject ASCII whitespace/control characters (`<= 0x20`, `0x7f`), require valid alphabetic `as` on `rel="preload"`, validate SRI `integrity` values against space-separated `sha256-|sha384-|sha512-` base64 tokens (`<= 512` chars), and reject control characters or oversized `media` queries (`<= 256` chars).
3. **Interactive Studio Workbench (`src/components/ProWorkbenches.tsx`)**:
   - Add the **`Pro Components`** preset to `NativeViewWorkbench` mounting `Tabs`, `Accordion`, `Dialog`, `ToastRegion`, and a 1,000-row `VirtualList` directly via `mountView()` with zero React VDOM and proper `ToastStore.dispose()` cleanup.
   - Enrich the **`Diagnostics`** preset with live `auditRenderTreeA11y()` and `renderResourceHintTags()` output alongside `inspectRenderTree()` and `createRenderDiagnosticsSession()`.
   - Add `aria-pressed={preset === id}` to `NativeViewWorkbench` preset selector buttons.

## Consequences

- Valdevra.js now ships reusable, zero-dependency, accessible Pro UI components directly inside `@valdevra/core/view` with zero impact on `@valdevra/core` root bundle size.
- Static native render-tree accessibility checks and SSR resource hint serialization enforce tighter parity with `auditAccessibilityHtml()` and CSP/SRI hygiene.
- Covered by `Phase 90` in `packages/core/src/core.test.ts` and `NativeViewWorkbench` SSR assertions in `packages/react/src/react.test.tsx`.
