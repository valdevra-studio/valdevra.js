# ADR-184: SEO/Styles Backslash Protocol-Relative Guards & Root `basePath` Asset Normalization

- **Status**: Accepted
- **Date**: 2026-12-23
- **Scope**: `src/valdevra/seoA11y.ts`, `src/valdevra/styles.ts`

## Context
During the `ADR-184` audit of Valdevra's SEO, metadata, styling, and asset-manifest utilities, two concrete security and correctness defects were found:
1. **Backslash protocol-relative URL bypasses (`seoA11y.ts`, `styles.ts`)**: `isSafeHttpOrRelativeUrl()` and `normalizeCanonicalUrl()` in `seoA11y.ts` rejected `//` prefixes but allowed `/\evil.example`, which browsers normalize to `//evil.example`. `isSafeAssetScheme()` in `styles.ts` (backing `renderFontFaceCss()` and `renderResponsivePicture()`) similarly allowed `/\` and `\` prefixes.
2. **Protocol-relative asset paths for `basePath: '/'` (`styles.ts`)**: In `buildAssetManifest()` and `resolveAssetUrl()`, joining `basePath === '/'` via `` `${basePath}/${rel}` `` emitted `//app.<hash>.css`, which browsers interpret as a protocol-relative external origin URL instead of a root-relative path.

## Decision
1. Rejected `/\` prefixes in `isSafeHttpOrRelativeUrl()` and `normalizeCanonicalUrl()` (`seoA11y.ts`), and rejected both `/\` and leading `\` prefixes in `isSafeAssetScheme()` (`styles.ts`).
2. Normalized root `basePath` joining in `buildAssetManifest()` and `resolveAssetUrl()` using `${basePath === '/' ? '' : basePath}/${rel}` so root-mounted manifests always emit single-slash root-relative paths.

## Verification
- Added `Phase 166` regression tests in `packages/core/src/core.test.ts` verifying `renderSeoHeadTags()`, `auditSeoMetadata()`, `normalizeCanonicalUrl()`, `renderFontFaceCss()`, `renderResponsivePicture()`, `buildAssetManifest({ basePath: '/' })`, and `resolveAssetUrl()`.
