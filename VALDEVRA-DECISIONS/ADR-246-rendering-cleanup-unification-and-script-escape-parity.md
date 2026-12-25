# ADR-246: Rendering Boundary Cleanup, Streaming Suspense Rejection Safety & Script JSON Escaping Parity

- **Status:** Accepted
- **Date:** 2026-12-25
- **Supersedes / Extends:** [ADR-222](./ADR-222-rendering-parity-scheduler-clear-and-rsc-error-escaping.md), [ADR-224](./ADR-224-storage-etag-rfc9110-and-router-script-escape.md), [ADR-244](./ADR-244-pro-maturity-analytics-and-v2-reconciliation.md)
- **Scope:** `src/valdevra/view.ts`, `src/valdevra/viewInterop.ts`, `src/valdevra/ssr.ts`, `src/valdevra/streaming.ts`, `src/valdevra/router.ts`, `src/valdevra/runtimeInternals.ts`, `src/valdevra/analytics/*`, `packages/core/src/core.test.ts`

## Context

An end-to-end audit of Valdevra's native rendering engine and browser bundle budgets identified five subtle runtime, cleanup, and escaping edge cases plus duplicated helper logic pushing `@valdevra/core` and `@valdevra/core/view` close to their browser ESM size caps:

1. **Nested Slot Child Ordering & Partial Sibling Cleanup:** `renderIntoArray()` in `src/valdevra/view.ts` previously used a synthetic `tempParent` proxy, causing nested reactive slots inside `<For>` to bypass tracking and invert initial LIS insertion order (`betaalpha` instead of `alphabeta`), while initial throws in `<Show>`, `<For>`, `<ErrorBoundary>`, and `<Suspense>` duplicated region cleanup and risked leaving partial DOM siblings or disposers attached.
2. **Streaming `<Suspense>` Rejected Promises:** A rejecting promise thrown during `renderViewToStream()` or cancelled mid-stream could emit `UnhandledPromiseRejection` before boundary resolution or surface `[object Promise]` instead of the underlying error message inside `data-vwf-stream-error="true"`.
3. **JSON Script Escaping Parity:** `view.ts`, `ssr.ts`, and `streaming.ts` carried separate `<script>` JSON string escape helpers with slightly divergent escaping behavior for `>`, `&`, `\u2028`, and `\u2029`.
4. **Percent-Encoded Fragment Scroll Targets:** `bindBrowserRouter()` matched `hash.slice(1)` verbatim without safe `decodeURIComponent()` decoding for percent-encoded IDs like `#section%20one`.
5. **Browser ESM Budget Discipline:** Duplicated shallow/recursive sanitization helpers, UTF-8 text coders, and renderer diagnostic wrappers unnecessarily inflated `@valdevra/core` and `@valdevra/core/view` browser bundles.

## Decision

1. **Direct Ordered `renderIntoArray()` & Unified `mountReactiveRegion()`:**
   - Replace the `tempParent` DOM proxy in `renderIntoArray()` with direct `beforeRef` / `trackNodes` propagation through `appendChildView()` and splat replacement (`trackNodes.splice(baseLen, ..., ...out)`), preserving exact DOM ordering and cleaning up any partially inserted siblings or created `<For>` entries on synchronous throw without disturbing reused existing entries.
   - Extract `mountReactiveRegion()`, `cleanupRegionMount()`, and `pushFrameHook()` in `src/valdevra/view.ts` and `withOp()` in `src/valdevra/viewInterop.ts`.
2. **Eager Rejection Attachment in Streaming `<Suspense>`:**
   - Immediately attach `.catch()` inside `createSerializedTreeRenderer()`'s `<Suspense>` branch to capture the resolved `Error` instance and prevent `UnhandledPromiseRejection` on cancelled/aborted streams or sibling failures, surfacing `escapeHtmlText(errObj.message)` in `data-vwf-stream-error="true"`.
3. **Shared Helpers & Script Escaping Parity:**
   - Standardize `view.ts`, `ssr.ts`, and `streaming.ts` onto `escapeJsonForScript()` (`htmlInternals.ts`), consolidate `sanitizeShallowRecord()`/`sanitizeJsonTree()`/`utf8`/`utf8Dec` in `runtimeInternals.ts`, and decode `hash.slice(1)` safely in `router.ts` (`try { hashId = decodeURIComponent(hashId); } catch {}`).

## Consequences

- `@valdevra/core` (`153,542 B` gzip `<= 153,600 B`) and `@valdevra/core/view` (`91,727 B` min `<= 92,160 B`, `32,580 B` gz `<= 32,768 B`) stay well within browser ESM budgets with `0` `node:*` imports.
- `packages/core/src/core.test.ts` adds `ADR-246` regression coverage for sibling cleanup, rejecting `<Suspense>` streams, script JSON escaping parity, and percent-encoded router scrolling (`409` workspace tests total).
