# ADR-037: Reactive Signals Kernel — Zero-Glitch Push-Pull DAG, Effect Scopes & Proxy Collections

- **Status**: Accepted (`Phase 42`)
- **Date**: `2026-12-17`
- **Owner**: Valdevra Architecture Team

## Context

Previous `src/valdevra/signals.ts` (`@valdevra/core/signals`) used eager set-based push propagation where `computed()` eagerly evaluated on every upstream `.set()` without state versioning (`STATE_CLEAN` / `STATE_CHECK` / `STATE_DIRTY`), creating intermediate diamond glitches (`A -> B & C -> D`) and missing early cutoff memoization when computed outputs stayed unchanged. In addition, the kernel lacked `effectScope()` lifecycle grouping (including `pause()`/`resume()`, detached scopes, and LIFO `onScopeDispose()`), `writableComputed()`, `O(1)` keyed `createSelector()`, reactive `Map` and `Set` collection tracking, batched `Array` mutation and `toRaw()` identity search semantics, `shallowReactive()`, `readonly()`, `shallowReadonly()`, `markRaw()`, multi-source/deep/`once`/`flush: 'microtask'` `watch()` and `watchEffect()`, `.dispose()`, and infinite flush-loop protection (`INFINITE_EFFECT_LOOP`).

## Decision

1. **Two-Phase Push-Pull Topological DAG (`src/valdevra/signals.ts`, `@valdevra/core/signals`)**:
   - Mark downstream graph nodes during writes (`STATE_DIRTY` for direct dependents, `STATE_CHECK` transitively) before pulling values through version-stamped `DependencyRecord` links via `hasAnySourceChanged()`, guaranteeing strictly single recomputations on diamond topologies (`A -> B/C -> D -> effect`), dynamic branch unsubscription, lazy `computed({ lazy: true })`, early cutoff skipping whenever `equals(prev, next)` holds, and cyclic-update detection (`CIRCULAR_DEPENDENCY`, `INFINITE_EFFECT_LOOP`).
   - Add `writableComputed()` (and overloaded `computed({ get, set })`), `Signal.dispose()`, `ComputedSignal.dispose()`, per-listener batched `.subscribe()` coalescing, and `EffectOptions.scheduler`.
2. **Effect Scopes & `O(1)` Keyed Selectors**:
   - Implement `effectScope(detached?)`, `getCurrentScope()`, and `onScopeDispose()` with parent/child nesting, LIFO cleanup unwinding, and `pause()` / `resume()` batching across effects and nested child scopes; bind `computed`, `effect`, `watch`, `createSelector`, and `createAsyncResource` cleanup to the active scope automatically.
   - Implement `createSelector(source, equals?)` backed by per-key signals so list selection changes only notify the outgoing and incoming selected keys (`O(1)`).
3. **Collection Proxies, Access Modifiers & Scheduler Watchers**:
   - Implement full reactive proxies for `Map` and `Set` (key/item signals plus `size`/`values`/`keys`/`entries`/`forEach`/`[Symbol.iterator]`), batched `Array` mutators (`push`/`pop`/`shift`/`unshift`/`splice`/`sort`/`reverse`) and `toRaw`-aware `includes`/`indexOf`/`lastIndexOf`, plus `shallowReactive()`, `readonly()`, `shallowReadonly()`, `markRaw()`, `isReadonly()`, `isShallow()`, and `isProxy()`.
   - Extend `watch()` with multi-source array tracking, cyclic-safe `deep` depth traversal, `{ once: true }`, and `{ flush: 'microtask' }` coalescing, alongside `watchEffect(fn, { flush: 'sync' | 'microtask' })`.

## Consequences

- `@valdevra/core/signals` remains 100% browser/Edge/Node portable with zero external dependencies and zero `node:*` imports.
- Diamond signal graphs evaluate without glitches, UI selection scales in `O(1)`, reactive collections track keys granularly, and components/routes clean up whole reactive subtrees deterministically through `effectScope()`.
