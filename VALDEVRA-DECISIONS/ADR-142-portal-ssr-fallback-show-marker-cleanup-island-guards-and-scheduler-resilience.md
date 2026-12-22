# ADR-142: Portal `ssrFallback` Hydration, Show Unclosed Marker Reuse, `runComponent()` Throw Cleanup, Island Guards & Scheduler Error Resilience

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/view.ts`, `packages/core/src/core.test.ts`, `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md`, `VALDEVRA-RENDERING-GAP-ANALYSIS.md`, `VALDEVRA-RENDERING-IMPLEMENTATION-ROADMAP.md`

## Context

Auditing the native browser DOM and hydration engine (`src/valdevra/view.ts`) revealed five correctness and resilience defects:

1. **`<Portal ssrFallback>` hydration mismatch**: `renderViewToString()` emits `portalProps.ssrFallback`, but `hydrateSlice()` never consumed those SSR nodes before mounting the portal anchor, causing spurious `extra-nodes` mismatches and shifting subsequent sibling nodes.
2. **Unclosed `<!--vwf-d-->` marker leak on `<Show>`**: When `consumeCommentRegion('vwf-d', '/vwf-d', 'vwf-show', ...)` encountered an unclosed open marker, it inserted a fallback `vwf-show` comment anchor into the DOM, yet the `<Show>` branch checked `if (region?.closed)` and fell through to the non-reactive component path, leaving an orphaned comment marker behind.
3. **Cleanup leak in `runComponent()`**: If `mountRendered()` threw after component setup (for example, from a crashing child component or strict `HYDRATION_MISMATCH`), `registerDisposer()` was never reached, leaking `compDisposers` and `frame.cleanupCallbacks`.
4. **Island registry prototype lookup & legacy `matchMedia`**: `hydrateIslands()` checked `UNSAFE_PROP_KEYS` without verifying `Object.prototype.hasOwnProperty.call(registry, name)`, allowing inherited keys like `toString` past validation. For `data-vwf-hydrate="media"`, legacy `MediaQueryList` objects exposing only `addListener`/`removeListener` (or no listener API) silently never activated.
5. **Silent batch drop in `createRenderScheduler()`**: If a queued task threw during `runQueue()`, the queue had already been cleared so subsequent tasks in the same flush were silently skipped and never executed.

## Decision

1. Consume `portalProps.ssrFallback` (primitives, arrays, fragments, and matching intrinsic element nodes) without side effects in `hydrateSlice()` before inserting the `vwf-portal` anchor.
2. Reuse `region` for both closed and unclosed comment markers in the `<Show>` hydration branch.
3. Catch throws from `mountRendered()` inside `runComponent()`, run `runDisposers(compDisposers)` and `flushCleanups()`, and rethrow.
4. Enforce `Object.prototype.hasOwnProperty.call(registry, name)` in `hydrateIslands()` and support legacy `mql.addListener`/`mql.removeListener` (falling back to immediate activation when neither listener API exists).
5. Execute all remaining tasks in a scheduler flush batch when a task throws, preserving and rethrowing the first error afterward.
6. Sync `VALDEVRA-RENDERING-GAP-ANALYSIS.md` and `VALDEVRA-RENDERING-IMPLEMENTATION-ROADMAP.md` (previously at `ADR-122`) alongside `docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md` through `ADR-142`.

## Consequences

- Hydrating SSR trees containing `<Portal ssrFallback>` produces zero false mismatches and keeps trailing siblings aligned.
- Component setup cleanups execute reliably even when a child throws during mount or strict hydration.
- Island lookup ignores inherited `Object.prototype` keys and activates properly on legacy `matchMedia` implementations.
- Render scheduler flushes never silently drop sibling tasks when one task throws.
- Phase 138 regression tests in `packages/core/src/core.test.ts` cover all five behaviors.
