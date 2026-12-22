# ADR-119: View Interop Resource Security, Dedupe Normalization, A11y Audit Accuracy, and Diagnostics Hardening

- **Status**: Accepted
- **Date**: 2026-12-22
- **Scope**: `src/valdevra/viewInterop.ts`, `packages/core/src/core.test.ts`

## Context

An enterprise hardening audit of `src/valdevra/viewInterop.ts` uncovered five real security, correctness, and robustness gaps:

1. **Resource hint URL bypasses**: `isSafeHintHref()` blocked `//`, `javascript:`, `vbscript:`, and non-image/SVG `data:`, but missed backslash protocol-relative URLs (`/\evil.com`, `\evil.com`) and arbitrary unknown schemes (`file:`, `ftp:`, etc.).
2. **Resource hint deduplication & nonce validation**: `dedupeRenderResources()` did not normalize `as`/`crossorigin` casing or trim `media`, allowing duplicate `<link>` tags such as `as="FONT"` and `as="font"`. `renderResourceHintTags()` also emitted `nonce` values containing whitespace or control characters.
3. **Static A11y audit edge cases**:
   - `<label for="...">` inside `aria-hidden="true"` still registered in `labelForIds`, masking `INPUT_MISSING_LABEL` on visible inputs.
   - `isFocusableElement()` checked `href.length > 0` instead of `href.trim().length > 0`, diverging from `LINK_MISSING_NAME`.
   - `readStaticProp()` read inherited prototype properties instead of own properties.
4. **Diagnostics detail coercion crash**: `createRenderDiagnosticsSession().record()` called `String(event.detail)` without error handling, throwing `TypeError` on null-prototype objects.
5. **Stream diagnostics parity**: `createRenderer().renderToStream()` did not record synchronous throw errors in `diagnostics`, unlike `mount`, `hydrate`, `hydrateIslands`, `renderToString`, `renderPage`, and `transaction`.

## Decision

1. Hardened **`isSafeHintHref()`** to reject `/\` and `\` prefixes and enforce an explicit scheme allowlist (`http:`, `https:`, and non-SVG `data:image/`).
2. Added **`isSafeNonce()`** and normalized `as`, `crossorigin` (trimmed/lowercased), and `media` (trimmed) in **`dedupeRenderResources()`** and **`renderResourceHintTags()`**.
3. Updated **`auditRenderTreeA11y()`** to guard `<label for/htmlFor>` tracking with `!hiddenHere`, trim `href` in `isFocusableElement()`, and require own properties in `readStaticProp()`.
4. Guarded **`createRenderDiagnosticsSession().record()`** detail stringification with `try/catch` (falling back to `'[unserializable]'`).
5. Wrapped **`createRenderer().renderToStream()`** in `try/catch` to record synchronous error diagnostics with full parity across all renderer methods.

## Bundle Impact

Measured with esbuild against existing budgets (`scripts/test-compatibility.mjs`):

- `@valdevra/core`: `469,878 B / 471,040 B` (`-1,162 B` headroom, `0 B` delta)
- `@valdevra/core/view`: `91,237 B / 92,160 B` (`-923 B` headroom), gzip `31,153 B`
- `@valdevra/core/ui`: `87,490 B / 92,160 B` (`-4,670 B` headroom, `0 B` delta)

## Verification

- Covered by `Phase 116 (ADR-119)` in `packages/core/src/core.test.ts` (backslash/scheme hint filtering, normalized deduplication, nonce validation, `aria-hidden` label exclusion, whitespace `href` focusability, own-property `readStaticProp`, and null-prototype diagnostics detail handling).
