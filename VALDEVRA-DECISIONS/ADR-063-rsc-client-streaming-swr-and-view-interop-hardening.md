# ADR-063: RSC Client Flight Hardening, Streaming Timer/Error Containment, SWR Background Safety & View Transition Fallback Parity

## Status
Accepted (`Phase 69`)

## Context
Following the Phase 68 server-side RSC Flight stream hardening and `1.1.1` patch bump, a targeted audit of paired client rendering, streaming SSR/SSE, ISR/SWR, and view interop modules uncovered four concrete production bugs:
1. **`src/valdevra/rscClient.tsx` (`@valdevra/react`)**: `parseRscFlightLine()` accepted non-integer chunk ID prefixes (via `parseInt`) without stripping prototype-polluting keys; `reconstructFlightNode()` lacked cycle/depth limits for cyclic `$@` chunk references, did not use own-property lookups, and forwarded untrusted `dangerouslySetInnerHTML`, `srcdoc`, string `on*` handlers, and unsafe URL attributes (`javascript:`, `vbscript:`, `data:text/html`, `data:image/svg+xml`) onto intrinsic DOM elements; `callRscAction()` coalesced intentional `null` args to `{}`.
2. **`src/valdevra/streaming.ts` (`@valdevra/server`)**: `renderStreamingSsr()` `timeoutMs` and `createSseStream()` `heartbeatMs` were unclamped and could overflow V8 `setTimeout`/`setInterval` delays (`> 2_147_483_647 ms` firing at `1ms`); a throwing `slot.onError()` hook escaped the stream island handler leaving the stream unclosed; pre-aborted `createSseStream()` instances still emitted `retry:` frames before closing.
3. **`src/valdevra/staticRender.ts` (`@valdevra/server`)**: Background SWR revalidation promises (`bgPromise`) lacked a `.catch()` handler, allowing transient loader errors during stale-while-revalidate refreshes to surface as unhandled promise rejections in Node.js.
4. **`src/valdevra/viewInterop.ts` (`@valdevra/core/view`)**: `runViewTransition()` invoked `options.onError` on async callback rejections under native `startViewTransition`, but skipped `options.onError` for rejected promises in the fallback path; `attributeChangedCallback()` did not ignore empty attribute names.

## Decision
Apply surgical fixes across `rscClient.tsx`, `streaming.ts`, `staticRender.ts`, and `viewInterop.ts`, leaving `@valdevra/core`'s root minified browser bundle completely unchanged (`460,166 B / 460,800 B`), and cover every fixed edge case with Phase 69 regression tests across `@valdevra/react`, `@valdevra/server`, and `@valdevra/core`.

## Consequences
- Untrusted or malformed RSC Flight payloads cannot pollute prototypes, blow the call stack via cyclic chunk references, or inject unsafe intrinsic props/URLs through `<ValdevraRscOutlet />`.
- Streaming SSR, SSE heartbeats, and background SWR refreshes remain resilient against huge timer delays, throwing `onError` callbacks, pre-aborted signals, and transient loader failures.
- `runViewTransition()` now reports both sync and async errors consistently across native and fallback environments.
