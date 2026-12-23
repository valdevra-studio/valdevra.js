# ADR-159: Rendering Engine Region Node Order, Host Wiring, Scheduler ID `0`, Portal Hydration Fallback & A11y Scope Parity

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: Phase 153

## Context
A full line-by-line audit and production smoke run of the Valdevra.js rendering engine (`R1–R14`) uncovered six subtle production defects:

1. **Inverted node array order in `mountDynamicSlot()` and `mountSuspenseRegion()` (`src/valdevra/view.ts`)**: Both regions inserted their content *before* their comment anchor in the DOM (`[...currentNodes, anchor]`) yet returned `[anchor, ...currentNodes]`. Inside keyed `<For>` LIS reordering, iterating `entry.nodes` in order moved `anchor` ahead of its own content nodes and corrupted `cursorRef`.
2. **Incomplete `RenderHostAdapter` routing (`src/valdevra/view.ts`)**: `mountShowRegion()` and `appendChildView()` called `parent.appendChild(...)` directly instead of `insertNode(parent, ..., null)`, and region disposers in `mountForRegion()`, `bindRegionDispose()`, and `mountPortalRegion()` called `anchor.parentNode.removeChild(anchor)` directly instead of `host.removeNode(anchor, anchor.parentNode)`.
3. **Browser `requestAnimationFrame` ID `0` double-scheduling (`src/valdevra/view.ts`)**: `createRenderScheduler()` checked `if (timers[p]) return;`, treating spec-valid numeric handle `0` as unscheduled.
4. **Silent `onError` omission on synchronous `renderViewToStream()` throw (`src/valdevra/view.ts`)**: Synchronous errors thrown by the root render inside `ReadableStream.start()` rejected without invoking `options.onError`, preventing `createRenderer().renderToStream()` diagnostics from recording them.
5. **Component/accessor `Portal.ssrFallback` hydration leak (`src/valdevra/view.ts`)**: `hydrateSlice()`'s `skipSsr()` helper ignored function components and reactive accessors in `ssrFallback`, leaving SSR fallback DOM nodes orphaned and emitting false `extra-nodes` hydration mismatches.
6. **Missing component slot/context scope during static accessibility audits (`src/valdevra/viewInterop.ts`)**: `auditRenderTreeA11y()` and `extractStaticAccessibleText()` invoked function components directly without pushing a component slot/context frame, causing false `BUTTON_MISSING_NAME` errors on `<Slot>`-based components and skipping slotted descendants.
7. **Concurrent `/api/valdevra/benchmarks` event-loop coalescing race (`server.ts`)**: `setImmediate` could start the synchronous ~900 ms benchmark loop before the next I/O poll phase parsed a concurrent TCP request, and microtask cleanup cleared `benchmarkInFlight` before queued requests entered the handler, failing `npm run test:production-server`.

## Decision
- Return `[...currentNodes, anchor]` from both `mountDynamicSlot()` and `mountSuspenseRegion()`.
- Route all remaining DOM insertions/removals in `view.ts` through `host.insertNode` / `host.removeNode`.
- Guard scheduler handles with `timers[p] !== null && timers[p] !== false`.
- Invoke `options.onError?.(toErrObj(err))` before rethrowing synchronous root errors in `renderViewToStream()`.
- Export `withStaticComponentScope()` from `src/valdevra/view.ts` (reusing `pushComponentScope()`) and use it in `skipSsr()`, `extractStaticAccessibleText()`, and `auditRenderTreeA11y()`. Handle reactive accessors and cycle guards inside `skipSsr()`.
- Coalesce `GET /api/valdevra/benchmarks` in `server.ts` using unref'd poll-window timers so concurrent requests arriving across TCP poll ticks or during the synchronous CPU benchmark share the single flight.

## Consequences
- Zero new runtime dependencies and negligible bundle impact.
- Keyed `<For>` reordering of reactive accessor and `<Suspense>` items preserves exact DOM order and subsequent updates.
- Custom `RenderHostAdapter` implementations observe 100% of DOM mutations and disposals.
- Static WAI-ARIA 1.2 audits accurately inspect `<Slot>` and context-driven components.
- Concurrent production smoke benchmark coalescing passes deterministically.
