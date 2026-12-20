# Hydration

Hydration attaches reactive bindings and event listeners to existing server-rendered DOM nodes without wiping and recreating matching markup.

## Full & Partial Tree Hydration (`hydrateView`)
- `hydrateView(container, root, { document?, idPrefix?, onMismatch?, onMismatchStrategy? })`: adopts existing SSR DOM nodes (`MountStats.nodesAdopted`).
- Supports both markerless SSR output and marker-annotated SSR output (`hydrationMarkers: true` emits `<!--vwf-d-->`, `<!--vwf-for-->`, and `<!--vwf-eb-->` boundary comments).
- Mismatch detection reports `HydrationMismatchInfo` (`missing-node`, `tag-mismatch`, `text-mismatch`, `marker-missing`, `extra-nodes`) and supports `'recover'` (default: patches or replaces mismatched nodes) and `'throw'` (throws `ValdevraViewError` with code `HYDRATION_MISMATCH`).
- Note: markerless `ErrorBoundary` hydration consumes remaining sibling nodes under the parent; pass `hydrationMarkers: true` when rendering siblings alongside `ErrorBoundary` or multi-node `<For>` items.

## Progressive Island Hydration (`hydrateIslands`)
- Components marked with `island: true` emit `<div data-vwf-island="..." data-vwf-island-id="..." data-vwf-props="...">` wrappers with serialized non-function props (unsafe keys stripped).
- `hydrateIslands(rootElement, registry, { document?, mode?, onMismatch?, onMismatchStrategy? })` activates islands according to `data-vwf-hydrate`:
  - `load` (default): immediate hydration or mount.
  - `idle`: `requestIdleCallback` (with `setTimeout(..., 1)` fallback).
  - `visible`: `IntersectionObserver` (immediate fallback when unavailable).
  - `interaction`: `pointerdown`, `focusin`, `keydown`, `click` (capture, passive, once).
  - `media`: activates when `data-vwf-media` query matches via `matchMedia` (immediate fallback when unavailable).
- Every returned `MountedViewHandle.unmount()` cancels pending timers, observers, or listeners before disposing mounted effects.

See also: [Server Rendering](./SERVER-RENDERING.md) and [Streaming](./STREAMING.md).
