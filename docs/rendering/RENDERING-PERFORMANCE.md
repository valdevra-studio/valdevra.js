# Rendering Performance

Valdevra minimizes runtime allocations, DOM writes, and bundle size across both client and server rendering paths.

## Runtime Optimizations
- **Direct Signal Bindings**: Reactive text slots mutate `Text.data` in place (`O(1)`) without allocating or diffing virtual DOM subtrees.
- **Controlled Input Stability**: `input.value` is skipped when already equal to the next value, avoiding unnecessary browser DOM work and caret jumps.
- **Keyed LIS Reconciliation**: `<For>` computes Longest Increasing Subsequence indices (`computeLisIndexSet`, `O(n log n)`) to move only out-of-order nodes and reuse surviving DOM identity.
- **Memoization & Scheduling**: `memoComponent()` skips redundant subtree remounts; `createRenderScheduler()` deduplicates updates by key across `'sync' | 'microtask' | 'frame' | 'idle'` priorities.
- **Virtual Windowing**: `computeVirtualWindow()` limits mounted rows for large fixed- or variable-height lists without adding cost to normal lists.
- **Progressive Islands**: `hydrateIslands()` defers below-the-fold or interactive islands via `idle`, `visible`, `interaction`, and `media` triggers.

## Diagnostics & Micro-Benchmarks
- `MountStats` exposes runtime counters (`nodesCreated`, `nodesAdopted`, `nodesReused`, `nodesMoved`, `nodesRemoved`, `reactiveUpdates`, `activeDisposers`, `errorsRecovered`, `hydrationMismatches`).
- `inspectRenderTree()` performs cycle- and depth-safe static inspection, returning structural counts and warnings (unkeyed `<For>`, `<img>` missing `alt`).
- `createRenderDiagnosticsSession({ maxEvents? })` (`src/valdevra/viewInterop.ts`) records bounded ring-buffer mount/hydrate/update/mismatch/error/unmount timings.
- Benchmarks: `src/valdevra/benchmarks.ts` includes `view-virtual-window` and `view-tree-inspect`; compatibility budgets are enforced in `scripts/test-compatibility.mjs` (`@valdevra/core` root ≤ `450 KB` minified / `150 KB` gzip; `@valdevra/core/view` ≤ `90 KB` minified / `32 KB` gzip).

See also: [Rendering Testing](./RENDERING-TESTING.md) and [Rendering Core](./RENDERING-CORE.md).
