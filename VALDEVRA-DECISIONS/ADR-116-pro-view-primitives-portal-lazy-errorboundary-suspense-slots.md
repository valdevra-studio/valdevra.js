# ADR-116: Pro Core View Primitives — Zero-Remount `Show`, Reactive `Portal`, Resilient `lazyComponent`, `ErrorBoundary` `resetKeys`, `Suspense` Epoch Fencing & Safe Slots

- **Status**: Accepted (`VERIFIED`)
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/view.ts`, `packages/core/src/core.test.ts` (`Phase 113`)

## Context
Auditing the core native rendering primitives in `src/valdevra/view.ts` after `ADR-115` surfaced seven correctness and enterprise-resilience gaps:
1. `<Show>` recreated static child DOM subtrees whenever a reactive truthy condition changed object identity (e.g. `{ id: 1 }` → `{ id: 2 }`).
2. `<Portal>` evaluated function `target` getters only once at mount/hydration time, ignoring late-appearing or moving containers and risking stale cleanup targets.
3. `lazyComponent()` cached rejected promises permanently with no retry, backoff, timeout, or `.reset()` recovery.
4. `ErrorBoundary` lacked `resetKeys` auto-reset on prop/route changes and `onReset` reason callbacks (`'manual' | 'resetKeys'`).
5. `Suspense` lacked promise-epoch fencing against stale settled promises, `onPending`/`onResolve` lifecycle hooks, and clamped `timeoutMs` (`SUSPENSE_TIMEOUT`).
6. `useSlots().has()` returned `true` for `null` values and inherited prototype keys (`toString`, `constructor`); `assignSafeProps()` and slot maps did not use `Object.defineProperty`.
7. `runComponent()` did not flush pre-registered `onCleanup()` callbacks if a component body threw during initial execution.

## Decision
1. **Zero-remount `Show` (`ShowProps`, `mountShowRegion()`)**: Convert `Show` to a `ComponentType<ShowProps>` with optional `keyed?: boolean` (default `true` for callback children, `false` for static children). Route `Show` through `mountShowRegion()` in `appendChildView()` and marked `<!--vwf-d-->` branches in `hydrateSlice()`, preserving `capturedNs` (`ADR-103`).
2. **Reactive `Portal` (`mountPortalRegion()`)**: Share `mountPortalRegion()` across `appendChildView()` and `hydrateSlice()`, tracking function `target` getters via `effect()` with same-reference no-op checks, clean cross-container teardown, and `capturedNs` preservation.
3. **Resilient `lazyComponent()`**: Add optional `{ retries, retryDelayMs, timeoutMs }` (clamped to `[1, 2_147_483_647]`) and `.reset()` with `epoch` fencing so stale in-flight attempts cannot overwrite a newer load or reset.
4. **Pro `ErrorBoundary`**: Add `resetKeys?: readonly unknown[] | (() => readonly unknown[])` (shallow `Object.is` comparison) and `onReset({ reason: 'manual' | 'resetKeys', error })`, while preserving `ADR-111` initial fallback forwarding to `parentErrSink`.
5. **Pro `Suspense`**: Add `pendingEpoch` fencing, `onPending`, `onResolve`, and clamped `timeoutMs` (`SUSPENSE_TIMEOUT` surfaced to `errSink`), clearing timers on settle/retry/dispose.
6. **Own-property `assignSafeProps()` & `createComponentSlotsMap()`**: Write entries via `Object.defineProperty`, check `Object.prototype.hasOwnProperty.call(named, name)` in `has()`/`render()`, and return `false` from `has()` for both `undefined` and `null`.
7. **`runComponent()` cleanup-on-throw**: Flush `frame.cleanupCallbacks` when `compFn(props)` throws, keeping `ADR-106` `onMount()` frame restoration and `Phase 67` streaming `onErrorCaptured()` semantics intact.

## Consequences
- Zero external runtime dependencies and zero `node:*`/React imports in `@valdevra/core`.
- No export collision with the WAI-ARIA `Switch` toggle component in `src/valdevra/viewComponents.ts`.
- Covered by `packages/core/src/core.test.ts` (`Phase 113`).
