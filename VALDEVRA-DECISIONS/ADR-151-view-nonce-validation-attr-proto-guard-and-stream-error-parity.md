# ADR-151: View CSP Nonce Validation, Attribute Prototype Guard, Island Key Stripping, and Stream Error Parity

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/view.ts`, `packages/core/src/core.test.ts` (Phase 146)

## Context
During the rendering engine audit following `ADR-150`, five parity and hardening gaps were identified in `src/valdevra/view.ts`:
1. `isSafeAttrName()` matched `/^on[a-z]/i`, which allowed a bare `on` attribute during SSR even though DOM `bindElementProps()` already skipped `rawKey.length <= 2`.
2. `normalizeAttrName()` performed `HTML_ATTR_ALIASES[rawKey] ?? rawKey` without an own-property check, so props named `'toString'`, `'valueOf'`, or `'hasOwnProperty'` returned `Object.prototype` functions and crashed `isSafeAttrName()`.
3. `renderViewToStream()` and `renderValdevraPage()` emitted `nonce="${escapeHtmlAttr(nonce)}"` without rejecting whitespace, ASCII control characters, empty strings, or oversized values (`> 256` chars), diverging from `isSafeCspNonce()` in `src/valdevra/ssr.ts` and `isSafeNonce()` in `src/valdevra/viewInterop.ts`.
4. `buildSerializableIslandProps()` duplicated the reserved-key check instead of reusing `isReservedPropKey()`, allowing `key` to leak into `data-vwf-props` and `meta.props`.
5. `Suspense` streaming `renderResolved()` discarded non-`Error` thrown messages with `new Error('Async boundary failed')` instead of reusing `toErrObj(innerErr)`.

## Decision
1. Update `isSafeAttrName()` to `/^on(?:$|[a-z])/i` so bare `on` attributes are blocked during SSR consistently with DOM mounting.
2. Guard `normalizeAttrName()` with `hasOwnProp(HTML_ATTR_ALIASES, rawKey) ? HTML_ATTR_ALIASES[rawKey] : rawKey`.
3. Add private helper `safeNonceAttr(nonce?: string): string` accepting non-empty strings up to `256` characters free of `/[\s\u0000-\u001f\u007f]/`, returning HTML-escaped ` nonce="..."` or `''` (preserving quote/`<`/`>` escaping tested by existing SSR and core suites). Reuse it in both `renderViewToStream()` and `renderValdevraPage()`.
4. Reuse `isReservedPropKey(k) || typeof v === 'function'` in `buildSerializableIslandProps()` so `key` is excluded alongside `__proto__`, `constructor`, `prototype`, `children`, `slots`, and `ref`.
5. Replace the fallback `Error` construction in `Suspense` streaming `renderResolved()` with `toErrObj(innerErr)` so non-`Error` thrown strings retain their message.
6. Add optional `role?: 'dialog' | 'alertdialog'` to `Dialog` (`src/valdevra/viewComponents.ts`) and restore the missing `SkipLink`, `Spinner`, `formatRelativeTime`/`TimeAgo`, `ScrollArea`, and `ConfirmDialog` exports in `src/valdevra/viewProComponents.ts` required by `ProWorkbenches.tsx` and documented in `docs/rendering/RENDERING-PRIMITIVES.md`, deduplicating signal/getter reads with a shared `readSource()` helper.

## Verification & Bundle Impact
- Added **Phase 146** regression test in `packages/core/src/core.test.ts` covering bare `on`/`onClick` SSR omission, prototype-named attributes, invalid/oversized/valid nonces in `renderValdevraPage()` and `renderViewToStream()`, non-`Error` streaming `Suspense` error preservation, island `key` stripping, and the restored `@valdevra/core/ui` exports.
- Measured browser ESM minified sizes after edits:
  - `packages/core/src/index.ts`: `469,376 B` (`458.38 KB min / 148.61 KB gz`, under `460 KiB` budget)
  - `packages/core/src/view.ts`: `91,887 B` (`89.73 KB min / 30.73 KB gz`, `273 B` under `90 KiB` budget)
  - `packages/core/src/ui.ts`: `91,633 B` (`89.49 KB min / 26.29 KB gz`, `527 B` under `90 KiB` budget)
