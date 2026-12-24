# ADR-214: URL Sanitizer, Redirect, Route CSRF & RSC Origin Userinfo/Control-Char Guards

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/security.ts`, `src/valdevra/router.ts`, `src/valdevra/rsc.ts`

## Context

Continuing the URL, attribute, and CSRF origin hardening pass after `ADR-213` surfaced three remaining gaps:

1. **Duplicate `escapeHtmlAttr()` and credentialed `http(s)` URLs in `security.ts`**: `security.ts` maintained a local `escapeHtmlAttr()` that only escaped double quotes (not single quotes), and `sanitizeUrl()` accepted credentialed `http(s)://user:pass@` URLs.
2. **Credentialed redirect targets and CSRF header validation in `router.ts`**: `isSafeRedirectTarget()` accepted embedded `http(s)` userinfo credentials when `allowExternal` or `allowedOrigins` matched, and `createRouteRequestHandler()` CSRF checks did not reject ASCII control characters or embedded userinfo on `Origin`/`Referer`, and only blocked `\r`/`\n` (not full ASCII control characters) on `x-requested-with`.
3. **Credentialed and control-character origins in `rsc.ts`**: `createRscHandler()` `parseOrigin()` did not reject ASCII control characters or `parsed.username || parsed.password` when validating `Origin`, `Referer`, and `allowedOrigins`.

## Decision

- Reuse shared `escapeHtmlAttr()` and `hasHttpUserinfo()` from `htmlInternals.ts` in `security.ts`, drop the duplicate local `escapeHtmlAttr()`, and reject credentialed `http(s)` URLs in `sanitizeUrl()`.
- Reuse `hasHttpUserinfo()` from `htmlInternals.ts` in `router.ts`; reject credentialed `http(s)` URLs in `isSafeRedirectTarget()`; reject ASCII control characters and embedded userinfo in `createRouteRequestHandler()` CSRF `Origin`/`Referer` validation; and widen `x-requested-with` rejection to all ASCII control characters (`[\u0000-\u001f\u007f]`).
- Reject ASCII control characters and `parsed.username || parsed.password` inside `createRscHandler()` `parseOrigin()` for `Origin`, `Referer`, and `allowedOrigins`.

## Verification

- Added `ADR-214` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`.
- Verified via workspace/root tests, compatibility checks (including strict typechecks and browser ESM bundle budgets), docs check, strict lint/a11y/SEO/security audits, production build + smoke test, and `compile_applet` + `lint_applet`.
