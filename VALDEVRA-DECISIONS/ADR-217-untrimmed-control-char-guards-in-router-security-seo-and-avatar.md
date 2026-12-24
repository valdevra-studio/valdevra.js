# ADR-217: Untrimmed Control-Character Guards in Redirects, Outbound URLs, SEO Helpers & Avatar

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/router.ts`, `src/valdevra/security.ts`, `src/valdevra/seoA11y.ts`, `src/valdevra/viewProComponents.ts`

## Context

Finishing the `.trim()`-before-validation sweep from `ADR-214`–`ADR-216` found four remaining URL helpers that trimmed trailing/leading `\x0b`/`\x0c` before testing `CONTROL_CHAR_RE`:

1. **`router.ts` (`isSafeRedirectTarget()`)**: tested `CONTROL_CHAR_RE` on `trimmed` instead of raw `target`.
2. **`security.ts` (`validateOutboundUrl()`)**: tested an inline control/backslash regex on `trimmed` instead of raw `rawUrl`.
3. **`seoA11y.ts` (`isSafeHttpOrRelativeUrl()`, `isSafeAbsoluteHttpUrl()`, `normalizeCanonicalUrl()`)**: tested `CONTROL_CHAR_RE` on `trimmed` instead of raw `url`/`rawUrl`.
4. **`viewProComponents.ts` (`sanitizeAvatarSrc()`)**: tested `CONTROL_CHAR_RE` on `trimmed` instead of raw `raw` and kept a local `/^https?:\/\//i` regex instead of reusing `HTTP_HIER_RE`.

## Decision

- Validate raw untrimmed strings against `CONTROL_CHAR_RE` before calling `.trim()` in all four modules.
- Reuse shared `CONTROL_CHAR_RE` in `security.ts` and shared `HTTP_HIER_RE` in `viewProComponents.ts` from `htmlInternals.ts`.

## Verification

- Added `ADR-217` regression test in `packages/core/src/core.test.ts`.
- Verified via workspace/root tests, compatibility checks (including strict typechecks and browser ESM bundle budgets), docs check, strict lint/a11y/SEO/security audits, production build + smoke test, and `compile_applet` + `lint_applet`.
