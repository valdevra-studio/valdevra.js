# ADR-032: Native Component System & Independent Rendering Engine Hardening

- **Status**: ACCEPTED / IMPLEMENTED / VERIFIED
- **Date**: 2026-12-17
- **Relates To**: `TDR-034`, `src/valdevra/view.ts`, `packages/core/src/view.ts`, `packages/core/src/core.test.ts`, `packages/types/src/index.ts`, `packages/server/src/index.ts`, `src/components/ProWorkbenches.tsx`, `scripts/verify-pack.mjs`

## 1. Context

Categories 3 & 4 (Native Component System & Independent Rendering Engine) in `src/valdevra/view.ts` (`@valdevra/core/view`) already shipped zero-React `defineComponent()`, `h()`, `Show`, `Dynamic`, `Suspense`, `lazyComponent()`, `mountView()`, `renderViewToString()`, and `renderViewToStream()`, but production audit surfaced concrete architectural gaps:
- **`<For>` Re-Creation**: `For()` eagerly returned a static array on initial call rather than maintaining a keyed DOM reconciler, recreating every list element on reorder or insertion instead of preserving DOM node identity via Longest Increasing Subsequence (LIS).
- **Destructive `hydrateIslands()` & Missing `hydrateView()`**: `hydrateIslands()` called `mountView(..., { clearContainer: true })` and wiped SSR markup instead of performing non-destructive DOM adoption (`hydrateView()`) and in-place reactive binding across both markerless and marker-annotated SSR HTML.
- **Component Composition & Lifecycle Gaps**: `view.ts` lacked named/scoped slots (`Slot`, `useSlots`), deterministic cross-SSR/DOM IDs (`useId`), `<Portal>` target isolation, shallow prop memoization (`memoComponent`, `shallowEqualProps`), `normalizeChildren`, `onErrorCaptured` hooks, and live reactive `ErrorBoundary` capture + working `reset()`.
- **Streaming & Security Parity**: `renderViewToStream()` omitted `[data-vwf-island]` wrapping parity, `timeoutMs`, `AbortSignal`, and CSP `nonce` attributes, while SSR/DOM prop binding needed explicit blocking of inline `on*` strings, `javascript:`/`vbscript:`/`data:text/html` URLs, and `__proto__`/`constructor`/`prototype` keys.

## 2. Decision

1. **Keyed Longest Increasing Subsequence (LIS) `<For>` Reconciliation**:
   - Promote `For` to a first-class engine element symbol (`VWF_FOR`) backed by `mountForRegion()` and `computeLisIndexSet()` inside `createCoreDomEngine()`, reusing unchanged DOM instances in-place, minimizing `insertBefore` moves on reorders, disambiguating duplicate keys (`key#dup_N`), and cleanly toggling `fallback` nodes.
   - Track exact `nodesAdopted`, `nodesReused`, `nodesMoved`, `nodesRemoved`, `hydrationMismatches`, and `errorsRecovered` telemetry in `MountStats`.
2. **Non-Destructive `hydrateView()` & Auto-Detecting `hydrateIslands()`**:
   - Implement `hydrateView(container, root, options)` walking existing SSR DOM nodes (supporting both markerless HTML and `hydrationMarkers: true` comment boundaries `<!--vwf-d-->`, `<!--vwf-for-->`, `<!--vwf-eb-->`), binding event listeners and O(1) reactive text/attribute effects directly onto adopted nodes, and reporting/recovering or throwing on structural mismatches (`HydrationMismatchInfo`, `onMismatchStrategy: 'recover' | 'throw'`).
   - Default `hydrateIslands(rootElement, registry, { mode: 'auto' })` to non-destructive `hydrateView()` when SSR children are present and `mountView()` for empty island placeholders.
3. **Full Component Composition, Deterministic `useId()`, `Portal`, `memoComponent()` & Reactive `ErrorBoundary`**:
   - Add named/scoped `<Slot>` + `useSlots()` backed by an internal slot context token (`ACTIVE_SLOTS_CTX`) and context-scope snapshots across deferred reactive effects (`withRestoredContexts`), deterministic `useId(prefix)` synchronized across `renderViewToString()`, `renderViewToStream()`, `mountView()`, and `hydrateView()`, `<Portal target ssrFallback>`, `memoComponent()` / `shallowEqualProps()`, `normalizeChildren()`, and `onErrorCaptured()`.
   - Upgrade `ErrorBoundary` (`mountErrorBoundary`) with live signal recovery, working `reset()` callback via `batch()`, and bubbling errors thrown inside reactive child `effect()` updates.
4. **Streaming Parity & XSS/Prototype Hardening**:
   - Add `compFn.island` wrapping, `timeoutMs` fallback (`data-vwf-stream-timeout="true"`), `AbortSignal`, `onError`, and CSP `nonce` support to `renderViewToStream()` and `renderValdevraPage()`.
   - Enforce `isSafeAttrName()` (blocking inline string `on*` event attributes), `isSafeAttrUrl()` (blocking `javascript:`, `vbscript:`, and non-image `data:` URIs on `href`/`src`/`action`/`formaction`/`poster`/`cite`/`data`), and `assignSafeProps()`/`mergeSafeProps()` prototype-key stripping.

## 3. Eight-Value Evaluation

| Core Value | Impact Assessment |
| --- | --- |
| **Lightweight** | Zero external deps, zero React, zero `node:*` imports; `@valdevra/core/view` compiles to **`31.37 KB` (`32,118 B` / `10,890 B` gzip)** minified browser ESM. |
| **Independent** | Self-contained independent UI component runtime, keyed DOM reconciler, non-destructive hydrator, and streaming SSR engine with zero framework lock-in. |
| **Compatible** | Preserves clean markerless SSR output defaults and empty `[data-vwf-island]` mounting compatibility while adding `hydrateView()` and full `@valdevra/types` & `@valdevra/server` export parity. |
| **Professional** | Delivers production-grade composition (`Slot`, `useId`, `Portal`, `memoComponent`), strict TS generics, mismatch diagnostics (`HydrationMismatchInfo`), and an interactive `NativeViewWorkbench` (`<For>` reverse + `ErrorBoundary` reset). |
| **Performance** | O(n log n) LIS keyed reconciliation (`nodesMoved = 1` on rotated arrays), `memoComponent()` shallow skip, and O(1) adopted text-node updates creating `0` extra DOM nodes after mount/hydration. |
| **Secure** | Blocks inline `on*` string handlers, `javascript:`/`vbscript:`/`data:text/html` URLs, `__proto__`/`constructor`/`prototype` prop injection, and adds CSP `nonce` propagation on streamed/page scripts. |
| **Fast** | In-place SSR DOM adoption eliminates clear-and-remount layout thrashing during client hydration while keeping `@valdevra/core/view` under `11 KB` gzipped. |
| **Stability** | Reactive `ErrorBoundary` + `onErrorCaptured` + `reset()` contain child effect failures without tearing down sibling regions or leaking disposers on unmount. |
