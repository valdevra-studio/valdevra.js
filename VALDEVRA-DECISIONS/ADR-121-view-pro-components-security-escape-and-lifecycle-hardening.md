# ADR-121: View Pro Components Security, Escape Isolation, Prototype Guards & Async Disposal

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/viewProComponents.ts`, `packages/core/src/core.test.ts` (Phase 118)

## Context

An enterprise audit of `src/valdevra/viewProComponents.ts` (`@valdevra/core/ui`) surfaced six concrete security, lifecycle, and accessibility bugs:

1. **`sanitizeAvatarSrc()` backslash protocol-relative bypass**: Allowed `/\evil.com/...` and `\evil.com/...` through the leading-slash relative path check.
2. **`StatusDot` & `StatCard` prototype-key lookup**: `props.tone in STATUS_DOT_COLORS` and unguarded `TREND_WORDS[trend]` could match inherited `Object.prototype` keys such as `toString` or `constructor`.
3. **`TagInput` disabled `onInput` mutation**: Synthetic input events bypassed `disabled` and still updated the internal draft signal.
4. **`CopyButton` post-unmount timer leak & state write**: Pending `navigator.clipboard.writeText()` resolution/rejection after unmount still updated reactive state, invoked callbacks, and scheduled a new uncleaned reset timeout.
5. **`SearchField` & `MultiSelect` nested `Escape` leakage**: Clearing a non-empty `SearchField` or dismissing an open `MultiSelect` did not call `ev.stopPropagation?.()`, closing parent dialogs simultaneously.
6. **`MultiSelect` headless outside-click dismissal**: When `rootRef.current.contains` was absent in minimal DOMs, every `pointerdown` event fell through and immediately closed the listbox.

## Decision

1. Reject `//`, `/\`, and `\` prefixes in `sanitizeAvatarSrc()` before permitting single-slash relative URLs.
2. Guard `StatusDot` tone and `StatCard` trend lookups with `Object.prototype.hasOwnProperty.call(...)`.
3. Return early on `props.disabled` inside `TagInput`'s `onInput` handler.
4. Track a `disposed` flag flipped in `CopyButton`'s `onCleanup()` handler to cancel post-unmount state updates, callbacks, and reset timers.
5. Call `ev.stopPropagation?.()` on `Escape` in `SearchField` (only when non-empty) and in `MultiSelect` (only when open), keeping parent overlay dismissal intact when inactive.
6. Only trigger `MultiSelect` outside-click dismissal when `typeof rootRef.current.contains === 'function' && !rootRef.current.contains(target)`.

## Verification

- Covered by `Phase 118 (ADR-121)` in `packages/core/src/core.test.ts`.
- Verified with full workspace build, strict typecheck, lint, declaration checks, full test suites, compatibility bundle budgets, packing check, app build, production server tests, docs/workflow checks, and strict CLI audits.
