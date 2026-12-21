# ADR-115: Form Manual Error Preservation, Non-Integer FieldArray Guards & Router Race/URL Hardening

- **Status**: Accepted (`VERIFIED`)
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/form.ts`, `src/valdevra/router.ts`, `packages/core/src/core.test.ts` (`Phase 112`)

## Context

Auditing the reactive form and router engines revealed five correctness and hardening defects:

1. **`validateField()` clobbered unrelated manual errors (`src/valdevra/form.ts`)**: Unlike `setValue()` and `reconcileSyncErrors()`, `validateField()` cleared `syncOwnedErrors` and removed every error not present in `sync.errors` unless it had an async validator, wiping manual server errors on unrelated fields.
2. **Non-integer indices in `fieldArray` mutators (`src/valdevra/form.ts`)**: `remove()`, `move()`, and `swap()` checked only `< 0 || >= list.length`. Passing `NaN` bypassed both checks and caused `Array.prototype.splice(NaN, 1)` to delete index `0` or corrupt keys/values, while fractional indices truncated inconsistently.
3. **Superseded navigation races (`src/valdevra/router.ts`)**: `navigate()` omitted `controller.signal.aborted || currentSeq !== navSequence` checks after awaiting `notFoundRoute.loader()` and inside the `catch` blocks for `hydrateChainLazy()` and loader execution, allowing a cancelled navigation to overwrite `current`, reset `transition`, emit `errorHooks`, or invoke `afterHooks`.
4. **Link interception `href` trimming and control chars (`src/valdevra/router.ts`)**: `extractInternalTarget()` checked protocol prefixes before calling `.trim()` and did not reject ASCII control characters, allowing leading-whitespace external URLs to be treated as relative paths.
5. **Remote route client dedupe map eviction (`src/valdevra/router.ts`)**: `createRemoteRouteClient().load()` unconditionally called `inflightGets.delete(url)` in `.finally()`, allowing a separate signal-bearing request for the same URL to evict an active deduped non-signal GET.

## Decision

1. Update `validateField()` in `src/valdevra/form.ts` to remove only `syncOwnedErrors`-tracked entries (plus the validated field when valid), preserving unrelated manual errors.
2. Require `Number.isInteger(...)` in `fieldArray.remove()`, `fieldArray.move()`, and `fieldArray.swap()`.
3. Add `controller.signal.aborted || currentSeq !== navSequence` checks in `navigate()` after `notFoundRoute.loader()` and at the start of the `hydrateChainLazy()` and loader `catch` blocks.
4. Trim `href` and reject control characters (`/[\x00-\x1f\x7f]/`) in `bindBrowserRouter`'s `extractInternalTarget()` before protocol/origin checks.
5. Guard `inflightGets.delete(url)` with `if (inflightGets.get(url) === task)` in `createRemoteRouteClient().load()`.

## Consequences

- Field-level validation leaves manual/server errors on unrelated fields intact, and invalid `fieldArray` indices become safe no-ops.
- Overlapping router navigations cleanly discard late 404 results, lazy-module rejections, and loader rejections without corrupting active state or firing stale hooks.
- Link interception consistently ignores leading-whitespace external URLs and control-character URLs, and signal-bearing remote route loads no longer disrupt concurrent deduped GETs.
- Regression coverage is added in `packages/core/src/core.test.ts` (`Phase 112`).
