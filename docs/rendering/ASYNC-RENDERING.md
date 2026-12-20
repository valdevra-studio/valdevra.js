# Async Rendering

Valdevra coordinates lazy component loading and promise-throwing async boundaries across client mounting, synchronous SSR, and streaming SSR.

## Lazy Components (`lazyComponent`)
- `lazyComponent(loader, { name? })`: returns a component with `.preload()`.
- While loading, throws the pending promise so an enclosing `<Suspense>` boundary displays its fallback.
- On resolution, a reactive trigger re-renders the boundary with the loaded component; on rejection, throws the failure so an enclosing `<ErrorBoundary>` recovers.

## Suspense Boundaries (`Suspense`)
- Client mounting (`mountView`): displays `fallback` while a child throws a thenable, retries when the promise settles, and restores captured ancestor `provideContext()` scopes via `withRestoredContexts()` so resolved subtrees read the right context.
- Synchronous SSR (`renderViewToString`): catches thrown thenables and renders `fallback`.
- Streaming SSR (`renderViewToStream`): flushes `fallback` inside `<div id="vwf-b-N">`, captures ancestor `provideContext()` scopes and boundary-scoped `useId()` prefixes, and streams a `<template>` + nonce-aware swap `<script>` chunk when the promise settles.
- Hydration (`hydrateView`): hydrates already-resolved children synchronously.

## RSC Flight Integration (`src/valdevra/rsc.ts`)
- For server/client component boundaries, `@valdevra/server` exports `defineClientReference()`, `rscElement()`, `rscSuspense()`, `renderRscFlightStream()`, `defineServerAction()`, and `createRscHandler()`.

See also: [Streaming](./STREAMING.md) and [Error Recovery](./ERROR-RECOVERY.md).
