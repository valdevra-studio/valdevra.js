# ADR-185: View `srcset`/`imagesrcset` & Backslash URL Guards and `sanitizeSrcset()` Data-URL Preservation

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/view.ts`, `src/valdevra/security.ts`

## Context
During the `ADR-185` security and parity audit of Valdevra's rendering and HTML sanitization layers, two defects were identified:
1. **Backslash protocol-relative bypasses & unvalidated `srcset`/`imagesrcset` candidates (`view.ts`)**: `isSafeAttrUrl()` validated single URLs against `javascript:`, `vbscript:`, non-image `data:`, and non-`src` `data:image/svg+xml`, but did not reject `/\` or leading `\` prefixes (which browsers normalize to protocol-relative URLs) and did not split and validate comma-separated `srcset` / `imagesrcset` candidate lists during SSR or reactive DOM updates.
2. **Comma-bearing `data:image/*` truncation in `sanitizeSrcset()` (`security.ts`)**: Splitting raw `srcset` values unconditionally on `,` broke valid base64 data URIs (such as `data:image/png;base64,iVBORw0KGgo= 1x`) into two malformed fragments, causing `sanitizeHtmlSubset(..., { allowDataImages: true })` to drop legitimate embedded image candidates.

## Decision
1. Extracted `isSafeSingleUrl(lo, value)` in `src/valdevra/view.ts` to reject `/\`, leading `\`, `javascript:`, `vbscript:`, non-image `data:`, and non-`src` `data:image/svg+xml` (preserving `data:image/svg+xml` on `img[src]` and CSS `url(...)`, as well as legitimate `//cdn.example.com` protocol-relative URLs). Updated `isSafeAttrUrl()` to inspect each candidate in `srcset` and `imagesrcset` (case-insensitively), rejoining comma-bearing `data:[^,\s]*` segments before extracting the URL token and calling `isSafeSingleUrl()`.
2. Updated `sanitizeSrcset()` in `src/valdevra/security.ts` to rejoin comma-bearing `data:[^,\s]*` prefixes with their payload segment (`${cand},${rawParts[++i].trimEnd()}`) before splitting URL and descriptor so valid `data:image/{png,jpeg,jpg,gif,webp};base64,...` candidates survive sanitization when `allowDataImages: true` while unsafe schemes and `data:image/svg+xml` remain dropped.

## Verification
- Added `Phase 167` regression tests in `packages/core/src/core.test.ts` covering `renderViewToString()`, reactive `mountView()` attribute updates with `createTestDom()`, and `sanitizeHtmlSubset(..., { allowDataImages: true })`.
