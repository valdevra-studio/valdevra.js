# ADR-213: SEO/Canonical Credential & Scheme Guards, Bare `%` Color Parsing & Avatar Userinfo Rejection

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/seoA11y.ts`, `src/valdevra/viewProComponents.ts`

## Context

Continuing the rendering and metadata hardening pass after `ADR-212` uncovered three concrete gaps:

1. **Credentialed URLs in SEO metadata/sitemaps/robots and `Avatar` (`seoA11y.ts`, `viewProComponents.ts`)**: `isSafeAbsoluteHttpUrl()` and `sanitizeAvatarSrc()` accepted embedded `http(s)://user:pass@` userinfo credentials, allowing credential-bearing URLs in canonical links, OpenGraph/Twitter meta tags, sitemap `<loc>`/`<xhtml:link>` entries, `robots.txt` `Sitemap:` directives, and `<Avatar>` images.
2. **Permissive `normalizeCanonicalUrl()` (`seoA11y.ts`)**: `normalizeCanonicalUrl()` only rejected missing-`//` `http:`/`https:` schemes, allowing ASCII control characters, embedded `http(s)` credentials, and non-`http(s)` schemes such as `javascript:` or `data:` to pass through `new URL(trimmed, 'https://valdevra.local')`.
3. **Bare `%` tokens in `parseCssColor()` (`seoA11y.ts`)**: Passing `%` as an `rgb()` channel or alpha token produced `Number('') === 0` instead of returning `null`.

## Decision

- Reuse shared `hasHttpUserinfo()` and `escapeHtmlAttr()` from `htmlInternals.ts` in `seoA11y.ts`, and reuse `hasHttpUserinfo()` in `viewProComponents.ts`.
- Reject credentialed `http(s)` URLs in `isSafeAbsoluteHttpUrl()` and `sanitizeAvatarSrc()`.
- Reject ASCII control characters, credentialed `http(s)` URLs, and non-`http(s)` parsed protocols in `normalizeCanonicalUrl()` while preserving existing `//` and `/\` normalization behavior.
- Reject empty numeric payloads before calling `Number()` on `%`-suffixed tokens in `parseCssColor()`.

## Verification

- Added `ADR-213` regression test in `packages/core/src/core.test.ts`.
- Verified via workspace/root tests, compatibility checks (including browser ESM bundle budgets), docs check, strict typechecks, strict lint/a11y/SEO/security audits, production build + smoke test, and `compile_applet` + `lint_applet`.
