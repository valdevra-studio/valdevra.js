# ADR-076: Styles, Asset Manifest, SEO & A11y Hardening

- **Status**: Accepted
- **Date**: 2026-12-20
- **Scope**: `src/valdevra/styles.ts`, `src/valdevra/seoA11y.ts`, `packages/core/src/core.test.ts`

## Context

An audit of `src/valdevra/styles.ts` and `src/valdevra/seoA11y.ts` identified CSS/URL injection edge cases, an overly broad substring traversal check in the asset manifest builder, `$`-pattern template expansion in metadata merging, missing CSP nonce parity for JSON-LD scripts, non-finite numeric emission in sitemap/robots output, and protocol-relative URL misclassification in canonical URL normalization.

## Decision

1. **Styles & asset pipeline hardening (`src/valdevra/styles.ts`)**:
   - Reject CSS declaration injection delimiters (`;`, `{`, `}`, `\r`, `\n`, `</style`) in `defineDesignTokens()` token values, theme overrides, and `varRef()` fallbacks; escape CSS string literals inside `[data-theme="..."]` selectors.
   - Validate font source URLs against unsafe schemes (`javascript:`, `vbscript:`, non-font `data:`, protocol-relative `//`, control chars) in `renderFontFaceCss()` (skipping unsafe sources and omitting empty `@font-face` blocks), escape `font.family`, and strip delimiter/tag breakout characters from font descriptors (`format`, `weight`, `style`, `display`, `unicodeRange`).
   - Validate `options.src` in `renderResponsivePicture()` against unsafe schemes (`javascript:`, `vbscript:`, `data:image/svg+xml`, non-image `data:`, protocol-relative `//`, control chars).
   - Switch `buildAssetManifest()` from substring `includes('..')` to segment-aware traversal detection covering both raw and percent-decoded paths, while also rejecting backslashes, malformed percent-encoding, and control characters so legitimate filenames such as `hero..v2.png` remain valid.
2. **SEO & metadata hardening (`src/valdevra/seoA11y.ts`)**:
   - Reject ASCII control characters in `isSafeHttpOrRelativeUrl()` and `isSafeAbsoluteHttpUrl()`.
   - Replace `template.replace('%s', rawTitle)` with a replacer callback `() => rawTitle` in `mergePageMetadata()` so `$&`, `` $` ``, `$'`, and `$$` sequences are preserved literally.
   - Wrap `JSON.stringify()` in `buildJsonLdScript()` with contextual `TypeError` handling (including `undefined` output) and add optional `{ nonce?: string }` CSP nonce support forwarded from `renderSeoHeadTags(meta, options)`.
   - Guard `entry.priority` in `generateSitemapXml()` and `group.crawlDelay` in `generateRobotsTxt()` with `Number.isFinite()`.
   - Exclude protocol-relative `//` URLs from `isRelative` in `normalizeCanonicalUrl()`.

## Verification

- Added `Phase 80` regression tests in `packages/core/src/core.test.ts`.
- Verified via workspace tests, compatibility & bundle-budget checks, package pack checks, docs checks, production server smoke test, strict typecheck, lint, and headless Chromium runtime smoke check.
