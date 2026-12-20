# Static Rendering

Static Site Generation (SSG) and Incremental Static Regeneration (ISR) are implemented in `src/valdevra/staticRender.ts` (`@valdevra/server`).

## Defining Static & ISR Routes
- `defineStaticRoute({ path, mode?, title, description?, revalidateSeconds?, staleWhileRevalidateSeconds?, tags?, fallback?, getStaticPaths?, loader?, render })`.
- `mode` defaults to `'isr'` when `revalidateSeconds` is set, otherwise `'ssg'`. Routes marked `'ssr'` are skipped during static build and rendered on demand.
- `render()` accepts either raw HTML strings or native `ViewChild` trees (rendered via `renderViewToString()`).

## Static Site Build
- `buildStaticSite({ routes, nowMs?, now? })`: materializes route parameters (stripping route groups and rejecting prototype-polluting keys), generates HTML + JSON data paths + weak ETags + FNV content hashes, and returns `{ artifacts, artifactsByPath, manifest, durationMs }`.

## ISR Engine
- `createIsrEngine({ routes, initialArtifacts?, now?, allowAuthorizedCache?, maxCachedPages?, maxMemoryBytes? })` provides:
  - Fresh `HIT`, `STALE` (SWR background regeneration with single-flight coalescing), `MISS`, `REVALIDATED`, `BYPASS` (non-GET/HEAD, `ssr` mode, `no-cache`, or authorized/cookie requests unless opted in), and `NOT_FOUND`.
  - On-demand invalidation (`revalidatePath`, `revalidateTag`) fenced with invalidation epochs so stale in-flight renders cannot overwrite newer invalidations.
  - Conditional `304` responses via `If-None-Match`, `pruneExpired()`, `waitForPendingRevalidations()`, `toFetchResponse()`, `getCachedSnapshot()`, and `getStats()`.

See also: [Server Rendering](./SERVER-RENDERING.md) and [Rendering Performance](./RENDERING-PERFORMANCE.md).
