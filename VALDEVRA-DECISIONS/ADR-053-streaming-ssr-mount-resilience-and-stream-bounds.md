# ADR-053: Streaming SSR Bounds, SSE Backpressure, RenderCache & Endpoint Safety, AI Stream Caps & Cache/RAG Normalization

- **Status**: Accepted
- **Date**: 2026-12-19
- **Phase**: Phase 58
- **Categories**: Category 11 (Server & HTTP Infrastructure), Category 12 (SSR, Static Generation & Hydration), Category 19 (Caching Engine), Category 31 (Testing & Regression Coverage), Category 36 (Documentation)

## Context

End-to-end hardening audits across `src/valdevra/streaming.ts`, `src/valdevra/ssr.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/models/sse.ts`, `src/valdevra/adapters.ts`, and `src/valdevra/ai/memory/rag.ts` identified subtle security, stability, and boundary-normalization gaps:

1. **Streaming SSR & SSE frame/stream bounds (`streaming.ts`)**:
   - `renderStreamingSsr()` used string replacement with a raw `placeholderHtml` string (`replace(marker, placeholderHtml)`), allowing `$&`, `$1`, and `$'` sequences in fallback HTML to corrupt injected island shells; lacked island `timeoutMs`, external `AbortSignal` cleanup, bounded `maxChunkTraces`, cyclic prop guards in `defineIsland()`, and unbalanced `</template` escaping for `<template>` island chunks.
   - `formatSseFrame()` emitted `undefined` instead of `'null'` when `payload.data` serialized to `undefined` and stripped `\r`/`\n` without `\0` in `sanitizeSseField()`.
   - `createSseStream()` had `highWaterMark: 1` synchronous enqueueing without `pull()` backpressure (so `maxQueueSize` eviction did not drop overflowing queued frames before a consumer pulled), lacked `Number.isFinite()` checks on `heartbeatMs`/`retryMs`/`maxQueueSize`, and lacked CR/LF/`\0` validation on `toResponse()` headers.
2. **SSR serialization, Endpoint prototype immunity & RenderCache RFC parity (`ssr.ts`, `edgeHttp.ts`)**:
   - `renderSsrDocument()` escaped `<` but did not escape Unicode line separators (`\u2028`/`\u2029`) or wrap cyclic state errors cleanly.
   - `mountEndpoints()` assigned `req.headers`, `req.query`, and `req.params` directly onto plain objects without filtering `__proto__`/`constructor`/`prototype`.
   - `createRenderCache().toResponse()` compared `If-None-Match` by strict equality rather than RFC 9110 comma-separated list/`*` matching, missed CR/LF/`\0` checks on `contentType`/`cacheControl`, and did not strip `content-length`/`transfer-encoding` on `304`/`HEAD`.
3. **AI retry/repair normalization & unbounded stream buffers (`ai/models/resilience.ts`, `ai/models/sse.ts`)**:
   - `wrapResilientModel()`, `sleep()`, and `generateStructuredObject()` accepted `NaN`/`Infinity` in `maxRetries`, `baseDelayMs`, `maxDelayMs`, and `maxRepairAttempts`, causing `0 <= NaN` loop skips or `setTimeout(..., NaN)` busy-spins.
   - `parseSseStream()` and `parseNdjsonStream()` buffered chunks without a `maxBufferBytes` ceiling on long lines lacking newlines, and `parseSseStream()` only flushed trailing `data:` lines at EOF instead of trailing `event:`/`id:`/`data:` fields consistently.
4. **Cache adapter & RAG numeric bounds (`adapters.ts`, `ai/memory/rag.ts`)**:
   - `createMemoryCacheAdapter()` and `adaptRedisLikeCache()` did not guard `maxEntries`, `maxMemoryBytes`, or `ttlSeconds` with `Number.isFinite()` (causing `maxEntries: NaN` to disable eviction or sending `EX Infinity` to Redis).
   - `chunkDocument()`, `createInMemoryVectorStore()`, and `createHybridRetriever()` evaluated `NaN` in `maxChars`, `overlapChars`, `vectorWeight`, `topK`, `minScore`, `rrfK`, and `weights`.

## Decision

1. **Harden `src/valdevra/streaming.ts` & export options via `@valdevra/types`**: Escape `$` replacement patterns using function replacers in `renderStreamingSsr()`, add `timeoutMs`/`AbortSignal`/`maxChunkTraces` bounds and balanced `</template` escaping (`neutralizeUnmatchedTemplateClose()`), guard circular `defineIsland()` props, serialize `undefined` SSE payloads to `'null'` while scrubbing `\0`, validate header entries in `createSseStream().toResponse()`, and switch `createSseStream()` to `{ highWaterMark: 0 }` `pull()`-driven backpressure with `maxQueueSize` ring eviction.
2. **Harden `src/valdevra/ssr.ts` & deduplicate `matchesIfNoneMatch()` in `src/valdevra/edgeHttp.ts`**: Escape `\u2028`/`\u2029` in `serializeSsrStateJson()`, protect `normalizedHeaders`/`query`/`params` in `mountEndpoints()` with `setSafeStringProp()`, share `matchesIfNoneMatch()` across `ssr.ts` and `edgeHttp.ts`, strip `content-length`/`transfer-encoding` on `304`/`HEAD`, and validate `cacheControl`/`contentType` headers in `createRenderCache().toResponse()`.
3. **Harden `src/valdevra/ai/models/resilience.ts` & `src/valdevra/ai/models/sse.ts`**: Normalize retry/delay/repair integers cleanly via `Number.isFinite()`, check `signal.aborted` inside `generateStructuredObject()`, enforce configurable `maxBufferBytes` (`4 MiB` default) on `parseSseStream()` and `parseNdjsonStream()` (`MODEL_ERROR`), and flush trailing EOF SSE `event:`/`id:`/`data:` lines uniformly.
4. **Normalize numeric bounds in `src/valdevra/adapters.ts` & `src/valdevra/ai/memory/rag.ts`**: Apply finite normalization to cache `maxEntries`/`maxMemoryBytes`/`ttlSeconds` (including Redis `EX`) and RAG `maxChars`/`overlapChars`/`vectorWeight`/`topK`/`minScore`/`rrfK`/`weights`.

## Consequences

- **Positive**: Eliminates streaming `$` shell corruptions, unmatched `<template>` breakouts, unbounded pre-read SSE queuing, `mountEndpoints()` prototype poisoning, non-finite retry/cache/RAG bypasses, and unbounded AI stream line buffering with zero external runtime dependencies.
- **Verification**: Verified by Phase 58 regression suites across `src/valdevra/valdevra.test.ts` (`49/49` root suite / `48/48` compatibility root), `packages/server/src/server.test.ts`, `packages/ai-models/src/ai-models.test.ts`, and `packages/ai-memory/src/ai-memory.test.ts` (`124/124` non-React + `7/7` React workspace tests), strict TypeScript checks, `release:dry-run`, `docs:check`, and `valdevra doctor` (`15/15`).
