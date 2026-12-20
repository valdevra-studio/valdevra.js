# Rendering Primitives

Built-in structural primitives in `@valdevra/core/view` work identically across SSR (`renderViewToString` / `renderViewToStream`), client mounting (`mountView`), and hydration (`hydrateView`).

## Conditional & Dynamic Rendering
- `Show({ when, fallback?, children })`: evaluates static or accessor conditions reactively; accepts render callbacks `(value) => ViewChild` for narrowed truthy values.
- `Dynamic({ component, props?, fallback?, children? })`: swaps intrinsic tags or component references reactively.

## Keyed List Reconciliation (`For`)
- `For({ each, keyFn?, fallback?, children })`: tracks items by stable keys (with duplicate-key disambiguation) and updates DOM order using Longest Increasing Subsequence (`computeLisIndexSet`, `O(n log n)` moves) while reusing surviving DOM nodes and disposing removed item scopes.
- Renders `fallback` when the source array is empty.
- `inspectRenderTree()` warns when `<For>` omits `keyFn`.

## Portals & Windowing
- `Portal({ target, children?, ssrFallback? })`: mounts children into an external DOM target on the client (disposing cleanly on unmount) and renders `ssrFallback` during SSR/streaming.
- `computeVirtualWindow({ itemCount, scrollTop, viewportHeight, itemHeight, overscan? })`: pure fixed- and variable-height visible-range calculator with clamped non-finite inputs, returning `{ startIndex, endIndex, offsetTop, offsetBottom, totalHeight, visibleCount }`.

See also: [Reactive Rendering](./REACTIVE-RENDERING.md) and [Rendering Performance](./RENDERING-PERFORMANCE.md).
