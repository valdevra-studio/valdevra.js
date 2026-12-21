# ADR-111: SVG Data URI Navigable Guard, Initial ErrorBoundary Forwarding, Bare `on` Guard, Unclosed Comment Cleanup & Sync Transition Abort

- **Status**: Accepted
- **Date**: 2026-12-21
- **Context**: A core rendering engine audit of `src/valdevra/view.ts` and `src/valdevra/viewInterop.ts` uncovered five correctness and security edge cases:
  1. `isSafeAttrUrl()` permitted `data:image/svg+xml` on navigable and executable attributes (`href`, `xlink:href`, `action`, `formaction`, `data`, `cite`, `poster`, `background`), whereas SVG documents can contain embedded script or event payloads. Existing compatibility tests require preserving CSS `background: url(data:image/svg+xml;base64,...)` (which validates against `'src'`).
  2. On the initial synchronous throw path inside `ErrorBoundary`, fallback rendering was not wrapped in a `try/catch` forwarding non-thenable errors to `parentErrSink`, unlike the reactive error path—causing a throwing fallback to bypass enclosing parent boundaries.
  3. A bare `on` prop (`rawKey === 'on'`) bypassed `rawKey.length > 2` checks and could register an empty-string `""` DOM event listener or be invoked as a reactive attribute getter during SSR/DOM binding.
  4. In `consumeCommentRegion()`, an unclosed hydration open marker (`<!--vwf-d-->`, `<!--vwf-for-->`, `<!--vwf-eb-->`) reported `marker-missing` and inserted a fallback anchor without removing the orphaned comment node or advancing `cursor += 1`, leaving the stray marker to be re-processed as the next sibling.
  5. In `runViewTransition()`, if `options.signal` aborted synchronously inside `document.startViewTransition()`, the `abort` listener had not been attached yet, so `skipTransition()` never ran.

## Decision

1. Reject `data:image/svg+xml` inside `isSafeAttrUrl()` for every URL-bearing attribute except `'src'`, preserving `<img src>` and CSS `url(...)` compatibility while hardening `href`, `xlink:href`, `action`, `formaction`, `data`, `cite`, `poster`, and `background`.
2. Wrap both `ebProps.fallback(...)` evaluation and fallback rendering in `try/catch` inside `ErrorBoundary` (on both the reactive and initial synchronous throw paths) and forward non-thenable errors to `parentErrSink`.
3. Skip `rawKey === 'on'` (`rawKey.length <= 2`) in `bindElementProps()` while retaining the `rawKey.startsWith('on') && typeof rawVal === 'function'` skip in `renderIntrinsicAttrsToString()` so bare `on` never registers an empty event name or executes as a reactive attribute getter.
4. Call `removeDomNodes([cur], parent)` and increment `cursor += 1` in `consumeCommentRegion()` after inserting the fallback anchor for an unclosed open marker.
5. Check `if (options.signal.aborted) skipTransition();` immediately after registering the `abort` listener in `runViewTransition()`.

## Consequences

- Navigable and executable HTML/SVG attributes can no longer carry `data:image/svg+xml` payloads via `view.ts`, while existing CSS `url(data:image/svg+xml;base64,...)` compatibility remains intact.
- Nested `ErrorBoundary` trees consistently recover from synchronously thrown fallbacks on both initial mount and reactive updates.
- Malformed `on` props and unclosed hydration comment markers fail safely without leaking listeners or corrupting sibling hydration cursors.
- Aborted view transitions cancel deterministically even when aborted synchronously during `startViewTransition()`.
- Covered by `Phase 109` in `packages/core/src/core.test.ts`.
