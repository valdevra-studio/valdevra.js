# ADR-201: RenderCache 304 GET/HEAD Scoping, RSC `emitFrame()` Error Downgrade, Per-Line Flight Buffer Bounds & Tooltip Escape Timer Cancel

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 183

## Context

A follow-up audit of SSR caching, React Server Components streaming/client decoding, and native UI overlays (`src/valdevra/ssr.ts`, `src/valdevra/rsc.ts`, `src/valdevra/rscClient.tsx`, and `src/valdevra/viewComponents.ts`) identified four real correctness defects:

1. `createRenderCache().toResponse()` returned HTTP `304 Not Modified` whenever `If-None-Match` matched the cached ETag regardless of HTTP method, violating RFC 9110 §13.1.2 for non-`GET`/`HEAD` requests.
2. `renderRscFlightStream()`'s internal `emitFrame()` called `JSON.stringify(payload)` outside `try/catch`; payloads bypassing `serializeValue()` (such as client reference `chunks` metadata with a throwing `toJSON()`) could throw uncaught during frame emission.
3. `consumeRscFlightStream()` enforced `maxBufferBytes` against the raw incoming network chunk buffer *before* draining `\n`-delimited frames, falsely aborting valid multi-line chunks whose individual lines were well below `maxBufferBytes`.
4. `Tooltip`'s `Escape` handler only cancelled when `open.get()` was true and called `ev.stopPropagation()` directly, allowing a pending `delayMs` reveal timer to fire after `Escape` and throwing in minimal headless DOM events lacking `stopPropagation`.

## Decision

- **`src/valdevra/ssr.ts` (`createRenderCache().toResponse()`)**: Gate the `304 Not Modified` branch on `(method === 'GET' || method === 'HEAD') && matchesIfNoneMatch(...)` and reuse `method` for the `HEAD` null-body branch.
- **`src/valdevra/rsc.ts` (`renderRscFlightStream()` / `emitFrame()`)**: Wrap `JSON.stringify(payload)` in `try/catch` and downgrade serialization failures to a digested `E` frame respecting `options.exposeErrors`.
- **`src/valdevra/rscClient.tsx` (`consumeRscFlightStream()`)**: Drain complete `\n`-delimited frames first and enforce `maxBufferBytes` via `exceedsBufferLimit()` on each complete line, the remaining incomplete trailing buffer, and the final post-`done` flush line.
- **`src/valdevra/viewComponents.ts` (`Tooltip`)**: Trigger `hide()` on `Escape` when either `open.get()` or `timer !== null`, and use `ev.stopPropagation?.()`.

## Consequences

- `createRenderCache().toResponse()` complies with RFC 9110 §13.1.2 while preserving `304` for `GET`/`HEAD`.
- Unserializable RSC frame metadata downgrades cleanly to a redacted/digested `E` frame instead of aborting frame emission.
- Multi-line RSC Flight TCP chunks succeed when every individual line fits within `maxBufferBytes`, while oversized lines and unterminated fragments still throw `RangeError`.
- Pressing `Escape` during a delayed `Tooltip` reveal cleanly cancels the pending timer in both browser and headless DOM environments.
- Verified with regression tests in `packages/core/src/core.test.ts` (`142/142`), `packages/server/src/server.test.ts` + `packages/react/src/react.test.tsx` (`117/117`), `npm run typecheck:strict`, `npm run docs:check`, `compile_applet`, and `lint_applet`.
