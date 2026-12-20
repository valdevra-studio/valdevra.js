# Streaming

Valdevra supports streaming HTML rendering at both the native view layer (`src/valdevra/view.ts`) and the HTTP/SSE orchestration layer (`src/valdevra/streaming.ts`).

## Native View Streaming (`renderViewToStream`)
- `renderViewToStream(root, { maxDepth?, hydrationMarkers?, idPrefix?, timeoutMs?, signal?, nonce?, onError? })` returns a `ReadableStream<Uint8Array>`.
- Uses the shared `createSerializedTreeRenderer()` with `renderViewToString()` for full parity on HTML/attribute escaping, `trustedHtml`/`sanitizedHtml`, `<!--vwf-eb-->` / `<!--vwf-for-->` / `<!--vwf-d-->` markers, and `onErrorCaptured()`.
- Out-of-order `<Suspense>` boundaries flush fallback placeholders (`<div id="vwf-b-N">`) immediately, capture ancestor `provideContext()` scopes and boundary-scoped `useId()` prefixes, neutralize unmatched `</template` close sequences, and emit `<template>` + nonce-aware swap `<script>` chunks as promises resolve.
- Respects `timeoutMs` (finite positive millisecond deadline emitting `data-vwf-stream-timeout="true"`), `AbortSignal`, and stream cancellation without timer/listener leaks.

## Streaming SSR & SSE (`src/valdevra/streaming.ts`)
- `renderStreamingSsr({ title, shellHtml, preload?, islands?, timeoutMs?, signal?, maxChunkTraces? })`: streams document shell, preload `<link>`/`Link` headers (`buildPreloadLinks`), and async island slots (`defineIsland`) with unmatched `</template` neutralization and `getChunkTraces()`.
- `createSseStream({ signal?, heartbeatMs?, retryMs?, maxQueueSize? })` and `formatSseFrame()`: backpressure-aware (`highWaterMark: 0`) SSE stream with CRLF/NUL sanitization and strict HTTP header validation.

See also: [Async Rendering](./ASYNC-RENDERING.md) and [Hydration](./HYDRATION.md).
