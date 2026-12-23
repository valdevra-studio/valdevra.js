# ADR-193: Final HTTP(S) Authority-Separator and SVG Data-URL Parity Across Styles, SEO, Validator, SafeWire, Router, and Storage

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/{styles,seoA11y,router,validator,data,storage}.ts`
- **Follows**: `ADR-192`

## Context

Completing the repository-wide audit of `new URL()` parsers and `data:image/svg` checks after `ADR-190`–`ADR-192` turned up six remaining edge cases:

1. `src/valdevra/styles.ts` `isSafeAssetScheme()` returned `scheme === 'http' || scheme === 'https'` without verifying `://`, and `renderResponsivePicture()` checked `data:image/(?!svg\+xml)` instead of blocking bare `data:image/svg`.
2. `src/valdevra/seoA11y.ts` `normalizeCanonicalUrl()` called `new URL(trimmed, 'https://valdevra.local')` without rejecting authority-less `http:`/`https:` strings (while preserving `ADR-184`'s `/\` normalization contract).
3. `src/valdevra/router.ts` `bindBrowserRouter()` matched `/^https?:/i`, allowing clicks on `http:app.test/about` or `https:app.test/about` to resolve as same-origin SPA navigations, and did not bail out early on leading `\`.
4. `src/valdevra/validator.ts` `v.string().url()` accepted authority-less `http:`/`https:` inputs because WHATWG `new URL()` normalizes them silently.
5. `src/valdevra/data.ts` `deserializeWireData()` `$URL` decoding accepted authority-less `http:`/`https:` strings.
6. `src/valdevra/storage.ts` `verifySignedUrl()` accepted authority-less `http:`/`https:` strings before delegating to `new URL()`.

## Decisions

1. **Styles & Assets (`src/valdevra/styles.ts`)**
   - Require `trimmed.slice(scheme.length).startsWith('://')` for `http`/`https` schemes in `isSafeAssetScheme()`.
   - Tighten `renderResponsivePicture()` allowed data-URL regex to `/^data:image\/(?!svg(?:[+;,]|$))/i`.
2. **Canonical URLs (`src/valdevra/seoA11y.ts`)**
   - Throw `TypeError` for `/^https?:(?!\/\/)/i` in `normalizeCanonicalUrl()`, preserving `ADR-184`'s `/\` contract.
3. **Browser Router Link Guard (`src/valdevra/router.ts`)**
   - Bail out (`return null`) immediately when `rawHref` matches `/^https?:(?!\/\/)/i`, starts with `/\`, or starts with `\`.
4. **Validator, SafeWire & Storage (`src/valdevra/{validator,data,storage}.ts`)**
   - Reject `/^https?:(?!\/\/)/i` in `v.string().url()` (preserving non-HTTP schemes like `mailto:`), in `$URL` SafeWire decoding, and require `/^https?:\/\//i` for string inputs in `verifySignedUrl()`.
5. **Bundle Budget Deduplication (`src/valdevra/htmlInternals.ts`)**
   - Exported shared internal `HTTP_HIER_RE` and `BAD_HTTP_RE` from `htmlInternals.ts` and reused them across `view.ts`, `seoA11y.ts`, `router.ts`, `data.ts`, `security.ts`, and `validator.ts` to keep `@valdevra/core`'s browser ESM gzip size strictly within budget (`153,600 B`).

## Verification

- `packages/core/src/core.test.ts` `Phase 175`: `renderResponsivePicture`, `normalizeCanonicalUrl`, `v.string().url()`, `deserializeWireData`, and `bindBrowserRouter`.
- `packages/server/src/server.test.ts` `ADR-192` test extended with `verifySignedUrl()` assertions.
- `compile_applet`, `lint_applet`, `npm run test:compatibility`, `npm run pack:check`, `npm run test:workspaces`, `npm run docs:check`, and strict `valdevra` lint/a11y/SEO/security audits.
