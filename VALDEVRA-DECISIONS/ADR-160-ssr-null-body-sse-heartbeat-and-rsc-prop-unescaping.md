# ADR-160: SSR Null-Body Statuses, 500 Document `lang`/`nonce` Parity, SSE Heartbeat Backpressure & RSC Flight Prop Unescaping

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: Phase 154

## Context
A follow-up audit of the server rendering, static/ISR, streaming SSE, and RSC Flight client layers (`ssr.ts`, `streaming.ts`, `staticRender.ts`, `rscClient.tsx`) identified four concrete defects:

1. **Null-body status `TypeError` in `createRenderCache().toResponse()` (`src/valdevra/ssr.ts`)**: When callers passed a Fetch null-body status (`101`, `204`, `205`, or `304`) without matching `If-None-Match` or `HEAD`, `toResponse()` constructed `new Response(result.artifact.html, { status })`, which throws `TypeError` under the Fetch specification.
2. **Dropped `lang` and CSP `nonce` on `compileAppRoutes()` 500 documents (`src/valdevra/ssr.ts`)**: The catch handler rendered the error document without forwarding `matched.lang` or `matched.nonce`, losing route localization and CSP script nonces when a matched route loader or renderer threw.
3. **SSE heartbeat evicting queued data events under backpressure (`src/valdevra/streaming.ts`)**: `createSseStream()` unconditionally enqueued `: heartbeat\n\n` on its interval timer. When `queue.length >= maxQueueSize`, heartbeats shifted and dropped real queued SSE events.
4. **Unescaped `$$` string props in RSC Flight reconstruction (`src/valdevra/rscClient.tsx`)**: `rsc.ts` escapes every serialized string starting with `$` (`'$100'` → `'$$100'`, `'$$raw'` → `'$$$raw'`) in both children and props, but `reconstructFlightNode()` only unescaped `$$` on child text nodes, delivering double-dollar-prefixed prop strings to intrinsic elements and client components.
5. **ISR `toFetchResponse()` null-body status parity (`src/valdevra/staticRender.ts`)**: `toFetchResponse()` guarded `304`, `204`, and `HEAD`, omitting `101` and `205`.

## Decision
- In `createRenderCache().toResponse()`, strip `content-length` and `transfer-encoding` and pass `null` body for `HEAD` and statuses `101`, `204`, `205`, and `304`. Extend `createIsrEngine().toFetchResponse()` to match the same set.
- Forward `lang: matched.lang` and `nonce: matched.nonce` to `renderSsrDocument()` in `compileAppRoutes()`'s 500 error catch block.
- Guard `createSseStream()`'s heartbeat interval callback with `if (queue.length > 0) return;` so heartbeats never evict queued SSE events or pile up during backpressure.
- Add a cycle-safe, depth-bounded, prototype-safe `unescapeFlightPropValue()` helper in `src/valdevra/rscClient.tsx` and apply it to `cleanProps` values before intrinsic URL validation and prop assignment.

## Consequences
- Zero new runtime dependencies and no impact on the client entry bundle.
- `RenderCache` and `ISR` HTTP adapters handle all Fetch null-body statuses consistently.
- Matched SSR error responses preserve route language and CSP nonces.
- Slow SSE consumers never lose queued events to periodic heartbeat comments.
- RSC Flight string props starting with `$` (including nested arrays/objects and literal `$@` tokens) round-trip identically between server and client while preserving prototype and URL guards.
