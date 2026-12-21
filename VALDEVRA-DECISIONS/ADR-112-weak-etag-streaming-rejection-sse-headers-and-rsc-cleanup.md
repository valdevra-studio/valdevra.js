# ADR-112: RFC 9110 Weak `If-None-Match` Comparison, Streaming Timeout Rejection Guard, Case-Insensitive SSE Header Overrides & RSC Enqueue Cleanup

- **Status**: Accepted
- **Date**: 2026-12-21
- **Context**: An audit of Valdevra's server rendering, streaming, and RSC modules (`src/valdevra/ssr.ts`, `src/valdevra/streaming.ts`, `src/valdevra/rsc.ts`) identified four protocol, reliability, and resource-cleanup defects:
  1. `matchesIfNoneMatch()` in `ssr.ts` split headers naively on `,` (breaking quoted ETags containing commas) and performed strict string equality instead of RFC 9110 §13.1.2 / §8.8.3.2 weak comparison (`W/"tag"` vs `"tag"`).
  2. `renderStreamingSsr()` in `streaming.ts` passed `slot.resolve()` directly to `Promise.race([slot.resolve(), timeoutPromise])`. If a slot timed out and later rejected, no rejection handler was attached to the losing promise, causing an `UnhandledPromiseRejection` in Node.js.
  3. `createSseStream().toResponse()` in `streaming.ts` merged `init.headers` onto a plain object with `Object.defineProperty()`, so overriding a default header with different casing (e.g., `Cache-Control` or `Content-Type`) produced duplicate keys that Fetch `Headers` concatenated instead of replacing.
  4. `emitFrame()` in `rsc.ts` set only `closed = true` when `controller.enqueue()` threw, leaving `cancelled = false`, `timeoutTimer`, and `abortListener` active until the stream otherwise settled or timed out.

## Decision

1. Update `matchesIfNoneMatch()` to parse comma-separated entity-tags with quote awareness and compare opaque tags after stripping the case-sensitive RFC 9110 `W/` weak prefix.
2. Capture `const slotPromise = slot.resolve();` and attach a no-op `.catch(() => {})` when `timeoutPromise` is active before calling `Promise.race([slotPromise, timeoutPromise])`.
3. Build `mergedHeaders` with `new Headers(headers)` and `mergedHeaders.set(k, v)` inside `createSseStream().toResponse()` while preserving the prototype-pollution and header control-character guards.
4. Set `cancelled = true; closed = true; cleanup();` inside `emitFrame()`'s `catch` block in `renderRscFlightStream()`.

## Consequences

- Conditional `GET`/`HEAD` requests across `renderCache` and `staticRender` conform to RFC 9110 weak comparison and safely handle quoted commas in ETags.
- Late rejections from timed-out streaming SSR slots no longer crash Node.js processes with unhandled rejections.
- Mixed-case header overrides on SSE responses cleanly replace defaults instead of concatenating duplicate header values.
- Closed or broken RSC Flight streams immediately release timers and abort listeners.
- Covered by the `ADR-112` regression test in `packages/server/src/server.test.ts`.
