# Error Recovery

Valdevra isolates rendering failures at component and boundary scopes so broken subtrees degrade cleanly instead of tearing down an entire application.

## ErrorBoundary
- `ErrorBoundary({ fallback, onError?, children? })`: catches synchronous throws, rejected `lazyComponent()` loads, and errors raised inside reactive effect slots (`text`, attributes, `<For>`).
- `fallback` accepts either static `ViewChild` or `(error, reset) => ViewChild`. Calling `reset()` clears the error signal and increments the reset epoch inside `batch()` to retry mounting `children`.
- Thenables (Suspense promises) bypass `ErrorBoundary` and propagate to the nearest `<Suspense>`.
- Emits `<!--vwf-eb-->...<!--/vwf-eb-->` markers when `hydrationMarkers: true` in both `renderViewToString()` and `renderViewToStream()`.
- Increments `MountStats.errorsRecovered` on client recovery and `SsrViewRenderResult.errorCount` on synchronous SSR recovery.

## `onErrorCaptured()` Hook
- Register `onErrorCaptured((err) => boolean | void)` inside a component to observe or intercept descendant errors.
- Returning `false` stops propagation across client mounting, `renderViewToString()`, and `renderViewToStream()`.

## Hydration & Stream Failure Recovery
- Hydration mismatches emit `HydrationMismatchInfo` and recover in place by default (`onMismatchStrategy: 'recover'`).
- Streaming boundary errors render `<div data-vwf-stream-error="true">...</div>` (HTML-escaped), and streaming deadlines render `<div data-vwf-stream-timeout="true">Streaming boundary timed out</div>`.

See also: [Component Rendering](./COMPONENT-RENDERING.md) and [Rendering Security](./RENDERING-SECURITY.md).
