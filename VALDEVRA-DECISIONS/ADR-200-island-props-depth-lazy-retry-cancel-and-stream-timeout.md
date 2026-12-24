# ADR-200: Island Props Depth Sanitization, Lazy Retry Cancellation, Stream Timeout Diagnostics & Custom Element Reconnect Sync

- **Status**: Accepted
- **Date**: 2026-12-23
- **Phase**: 182

## Context

An audit of the native rendering engine (`src/valdevra/view.ts` and `src/valdevra/viewInterop.ts`) uncovered four correctness and reliability defects:

1. `hydrateIslands()` only performed shallow `mergeSafeProps(null, parsed)` on `JSON.parse(rawProps)`, allowing nested `__proto__` / `constructor` / `prototype` keys or deeply nested / cyclic payloads into island props.
2. `lazyComponent()` could leak long `retryDelayMs` backoff timers after `LazyWrapper.reset()` was invoked, and `LazyWrapper.preload()` did not guard against a reset occurring while `ensureLoaded()` was in flight.
3. `renderViewToStream()` did not emit `options.onError` when a `Suspense` boundary timed out via `options.timeoutMs`, leaving `createRenderer().renderToStream()` diagnostics silent on stream timeouts.
4. `defineCustomElement()` / `ValdevraCustomElement` could drift out of sync if an observed attribute was mutated directly while disconnected (when `attributeChangedCallback()` does not fire), without risking redundant `parseAttribute()` calls on unchanged attributes (`ADR-077`).

## Decision

- **`src/valdevra/view.ts` (`hydrateIslands()`)**: Introduce `MAX_ISLAND_PROPS_DEPTH = 32` and recursive `sanitizeIslandPropsValue(value, depth, ancestors)` using `UNSAFE_PROP_KEYS` and `Object.defineProperty()`. Throw `RangeError` past depth `32` and `TypeError` on cycles so the surrounding `try/catch` fails closed to `{}`.
- **`src/valdevra/view.ts` (`lazyComponent()`)**: Track `cancelRetryDelay` with `stopRetryDelay()` so `LazyWrapper.reset()` clears any active retry backoff timer and immediately unblocks the awaiting promise. In `LazyWrapper.preload()`, throw `ValdevraViewError(..., 'LAZY_COMPONENT_RESET')` if `!state.loaded` after `await ensureLoaded()`.
- **`src/valdevra/view.ts` (`renderViewToStream()`)**: Emit `options.onError?.(new ValdevraViewError(\`Streaming boundary "${boundary.id}" timed out\`, 'STREAM_TIMEOUT'))` when a `Suspense` boundary hits `options.timeoutMs`.
- **`src/valdevra/viewInterop.ts` (`defineCustomElement()`)**: Track last synced raw attribute values in `#attrRaw` so `connectedCallback()` re-syncs mutated observed attributes on reconnect while avoiding redundant `parseAttribute()` invocations when unchanged.

## Consequences

- Deeply nested, cyclic, or prototype-polluting island props fail closed to `{}` or strip unsafe keys recursively at all nesting levels.
- Resetting a retrying lazy component cancels pending backoff timers immediately and prevents stale `preload()` resolutions.
- Streaming `Suspense` timeouts are consistently surfaced through `options.onError` and renderer diagnostics with code `STREAM_TIMEOUT`.
- Custom elements stay consistent across disconnect/reconnect attribute mutations while preserving single-call `parseAttribute()` semantics (`ADR-077`).
- Verified by `npx tsx --test packages/core/src/core.test.ts` (`141/141` passing, including Phase 182 regression tests) and `npm run typecheck:strict` (exit `0`).
