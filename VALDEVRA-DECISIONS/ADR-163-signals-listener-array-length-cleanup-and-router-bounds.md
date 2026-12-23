# ADR-163: Signals Listener/Length/Cleanup/Abort Guards & Router History/Multipart Bounds

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/signals.ts`, `src/valdevra/router.ts`, `packages/core/src/core.test.ts`

## Context

A follow-up audit of the reactive core (`signals.ts`) and routing subsystem (`router.ts`) identified edge cases in batched direct listener disposal, effect stop cleanup errors, sparse/append reactive array `.length` notifications, async resource abort sequencing, `basePath` hash suffixes, unsafe query key serialization, history index consistency on cancelled `back()`/`forward()` transitions, `history.state.__vwfEntryId` validation, and multipart UTF-8 byte-budget enforcement.

## Decision

1. **Signals (`src/valdevra/signals.ts`)**
   - Guard batched `pendingDirectCallbacks` entries with `if (!disposed && directListeners.has(listener))` so listeners unsubscribed or disposed before `flushPending()` do not fire.
   - Wrap `effect()` `stop()` cleanup execution in `try/finally`, clearing `cleanupFn` before invocation so throwing cleanups never leave stale entries in `ownerScope.effects`.
   - Track `prevLen` in the reactive `set` trap when mutating arrays and update `propSignals.get('length')` when sparse or append index assignments change `obj.length` (hoisting `isArr = Array.isArray(obj)`).
   - Increment `requestSeq` in `createAsyncResource().abort()` to match `mutate()` and prevent late non-aborting resolutions from overwriting state.

2. **Router (`src/valdevra/router.ts`)**
   - Check `clean.startsWith(`${normalizedBase}#`)` in `withBasePath()` so hash-only suffixes do not double `basePath`.
   - Skip `UNSAFE_ROUTER_KEYS` in `serializeSearchParams()` to match `parseSearchParams()` and `flattenSearchParams()`.
   - Extract shared `stepHistory(delta, source)` for `back()` and `forward()`, rolling back `historyIndex` when a navigation is cancelled by a hook and no newer navigation superseded it (`navSequence === seqBefore + 1 && historyIndex === nextIdx`).
   - Validate `__vwfEntryId` with `isEntryId()` (`Number.isInteger(v) && v >= 0`) across initial state and `popstate` in `bindBrowserRouter()`.
   - Measure multipart `FormData` keys and string values with `TextEncoder().encode(...).byteLength` inside `parseActionRequestPayload()` so UTF-8 limits cannot be bypassed with multibyte characters.

## Verification

- Added Phase 156 (`ADR-163`) regression test in `packages/core/src/core.test.ts`.
- Verified via `core.test.ts`, workspace tests, compatibility bundle budgets, strict typecheck, docs check, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
