# ADR-060: Rendering Interop, Progressive View Transitions, Diagnostics & Real-Browser Verification (`Phase 65`)

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/{viewInterop,benchmarks}.ts`, `packages/core/src/view.ts`, `packages/core/src/core.test.ts`, `scripts/build-packages.mjs`

## Context

After Phase 64 (`ADR-059`), the `@valdevra/core` root browser ESM bundle sat at `449.99 KB` minified (`460,779 B / 460,800 B`), while `@valdevra/core/view` had ample headroom under its `90 KB` subpath budget. Four rendering roadmap items remained open:
1. **`R13.2`**: Real headless Chromium verification of SVG/MathML/`<foreignObject>` `namespaceURI`, non-destructive SSR hydration, form DOM properties, event listener options, and all five progressive `hydrateIslands()` strategies.
2. **`R11.2`**: Standards-compliant Web Component / Custom Element interoperability (`defineCustomElement()`).
3. **`R11.3`**: Progressive View Transitions wrapper (`runViewTransition()`).
4. **`R12.3` / `R13.3`**: Headless render diagnostics session (`createRenderDiagnosticsSession()`) and rendering micro-benchmarks for virtual windowing and tree inspection.

## Decision

1. Place optional interop, transitions, and diagnostics helpers in a dedicated zero-dependency module `src/valdevra/viewInterop.ts` re-exported from `@valdevra/core/view` (`packages/core/src/view.ts`) and listed in `CORE_FILES` (`scripts/build-packages.mjs`), **keeping `@valdevra/core` root untouched**.
2. Implement `defineCustomElement()` using a reactive view accessor inside `connectedCallback()` so observed attribute signal updates cleanly propagate through `h()` and `defineComponent()` (including `propsSchema` validation) without getter evaluation freezing values. Escape `</style` in injected shadow root styles and dispose cleanly on `disconnectedCallback()`.
3. Implement `runViewTransition()` as a progressive wrapper around `document.startViewTransition()` with `AbortSignal` skipping, error reporting, and synchronous fallback.
4. Implement `createRenderDiagnosticsSession()` as a bounded ring-buffer diagnostics collector with finite duration/timestamp clamping.
5. Add `view-virtual-window` and `view-tree-inspect` suites to `src/valdevra/benchmarks.ts`.
6. Execute end-to-end headless Chromium verification (`playwright-cli`) against compiled `@valdevra/core/view` bundles.

## Consequences

- `@valdevra/core` root remains strictly within its `450 KB` minified budget while `@valdevra/core/view` gains Web Component interop, View Transitions, and headless diagnostics.
- Real Chromium caught and validated the fix for reactive getter freezing inside `defineCustomElement()`.
- `R11`, `R12`, and `R13` are verified end-to-end across Node unit tests, benchmarks, and headless Chromium.
