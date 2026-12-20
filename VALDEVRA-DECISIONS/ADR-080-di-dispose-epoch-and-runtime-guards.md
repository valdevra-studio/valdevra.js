# ADR-080: DI Dispose Epoch Fencing & Runtime Lifecycle/Header Guards

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/di.ts`, `src/valdevra/runtime.ts`, `packages/core/src/core.test.ts`

## Context

An audit of `src/valdevra/di.ts` and `src/valdevra/runtime.ts` identified four subtle lifecycle, cache-isolation, and security defects:

1. In `di.ts`, `container.dispose({ keepAlive: true })` cleared `singletons` without bumping a generation epoch, so an async singleton factory still in flight during disposal would resolve afterward and silently repopulate `singletons` and `rootTransientDisposables`.
2. In `di.ts`, `scope.clear()` mutated `scopedInstances` in place without changing Map identity, leaving stale multi-registered `scoped` entries inside the owner container's `WeakMap` cache.
3. In `runtime.ts`, `registerHealthCheck()` accepted unsafe prototype keys (`__proto__`, `constructor`, `prototype`), and `createRequestScopeMiddleware()` reflected untrusted `x-request-id` headers directly to response headers without rejecting control characters or oversized values.
4. In `runtime.ts`, `app.stop()` did not skip modules in `'registered'` or `'destroyed'` state after a partial startup rollback, causing duplicate `onDestroy()` calls on rolled-back modules and spurious `onDestroy()` calls on uninitialized modules.

## Decision

1. **DI disposal epoch & scope reset (`src/valdevra/di.ts`)**:
   - Track `disposeEpoch` in `createInternalContainer()`, increment it inside `dispose()`, capture it at the start of `resolveOwnedAsync()`, and treat `disposeEpoch !== startEpoch` identically to container disposal (disposing the newly resolved instance and rejecting with `CONTAINER_DISPOSED`).
   - Reassign `scopedInstances` and `scopedAsyncInFlight` to fresh `Map` instances in `createScope().clear()` so `WeakMap`-backed multi-scoped caches never retain cleared instances.
2. **Runtime safety & lifecycle guards (`src/valdevra/runtime.ts`)**:
   - Reject `__proto__`, `constructor`, and `prototype` in `registerHealthCheck()`.
   - Reject `x-request-id` headers containing ASCII control characters or exceeding 128 characters in `createRequestScopeMiddleware()`, falling back to a generated request ID.
   - Skip `onDestroy()` inside `stop()` for modules whose status is `'registered'` or `'destroyed'`.

## Verification

- Added `Phase 84` regression tests in `packages/core/src/core.test.ts`.
- Verified via workspace tests, compatibility & bundle-budget checks, npm pack checks, documentation checks, production server smoke test, compilation, and linting.
