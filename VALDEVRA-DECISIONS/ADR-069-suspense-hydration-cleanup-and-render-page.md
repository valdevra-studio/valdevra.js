# ADR-069: Suspense Hydration Recovery, Fail-Safe Mount Cleanup, Idempotent Unmount & `renderer.renderPage()`

- **Status**: Accepted
- **Date**: 2026-12-20
- **Area**: Rendering Engine (`@valdevra/core/view`)

## Context
Follow-up inspection of `src/valdevra/view.ts` and `src/valdevra/viewInterop.ts` after `ADR-068` uncovered four lifecycle and hydration correctness issues plus one DX gap:

1. `<Suspense>` inside `hydrateSlice()` called `walk(spProps.children)` directly without catching thrown promises, rendering fallbacks, swapping content on settlement, or cleaning up on unmount.
2. `runComponent()` registered its disposer after running `onMount()` callbacks, and `createMountedHandle()` did not run `rootDisposers` when `run()` threw — leaking reactive effects, event listeners, and earlier `onMount()` cleanups on partial mount failure.
3. `MountedViewHandle.unmount()` cleared `container.textContent = ''` on every call; calling an old handle's `unmount()` twice after remounting a new view in the same container wiped out the new view.
4. `hydrateIslands()` passed non-object JSON values (`[1,2,3]`, `42`, `null`) from `data-vwf-props` directly into `mergeSafeProps()` and did not forward `idPrefix`.
5. `createRenderer()` lacked a single `renderPage()` helper composing `renderValdevraPage()`, `renderResourceHintTags()`, CSP `nonce`, `idPrefix`, and diagnostics.

## Decision
1. **Shared `mountSuspenseRegion()` (`src/valdevra/view.ts`)**:
   - Extracted the async boundary implementation into `mountSuspenseRegion()` reused by both `appendChildView()` and `hydrateSlice()` (no duplicated logic).
   - In `hydrateSlice()`, streamed `id="vwf-b-*"` placeholders have their child nodes adopted in-place before a `vwf-suspense` anchor while preserving following siblings, then swap cleanly when the pending promise settles (guarded against post-unmount updates).
2. **Fail-safe mount & component teardown (`src/valdevra/view.ts`)**:
   - Registered component disposers before invoking `frame.mountCallbacks` in `runComponent()`.
   - Added `catch` cleanup (`engine.runDisposers(rootDisposers)`) inside `createMountedHandle()` so failed mounts/hydrations always tear down partially created effects, listeners, and prior `onMount` cleanups.
3. **Idempotent `MountedViewHandle.unmount()` (`src/valdevra/view.ts`)**:
   - Guarded `unmount()` with an idempotency flag so repeated calls never clear a subsequent mount in the same container.
4. **Hardened `hydrateIslands()` (`src/valdevra/view.ts`)**:
   - Validated `data-vwf-props` parses to a non-null, non-array plain object before calling `mergeSafeProps()`, and forwarded `idPrefix`.
5. **`renderer.renderPage()` (`src/valdevra/viewInterop.ts`)**:
   - Added `RenderPageOptions` and `renderPage()` on `ValdevraRenderer` composing `renderValdevraPage()`, `renderResourceHintTags()`, `nonce`, `idPrefix`, and diagnostics.

## Verification
- Added `Phase 75` regression tests in `packages/core/src/core.test.ts` covering streamed `vwf-b-1` `<Suspense>` hydration + sibling preservation + async resolution, synchronous `<Suspense>` hydration, `onMount()` throw cleanup + effect disposal (`cleaned === 11`), idempotent `unmount()`, non-object `data-vwf-props` + `idPrefix` forwarding, and `renderer.renderPage()`.
- Verified via `compile_applet`, `lint_applet`, `npm run release:dry-run` (all 12 gates).
