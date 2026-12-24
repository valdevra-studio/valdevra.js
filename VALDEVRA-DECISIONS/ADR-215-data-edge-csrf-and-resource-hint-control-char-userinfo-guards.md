# ADR-215: Data Action & Edge CSRF Userinfo/Control-Char Guards and Resource Hint Trim Safety

- **Status**: Accepted
- **Date**: 2026-12-24
- **Modules**: `src/valdevra/data.ts`, `src/valdevra/edgeHttp.ts`, `src/valdevra/viewInterop.ts`

## Context

Following `ADR-214`, a sweep across the remaining CSRF header validators and resource-hint normalizers found three concrete gaps where JavaScript `.trim()` or missing userinfo/control-char checks let malformed values through:

1. **`data.ts` (`isSameOriginUrl`, `createActionHandler`)**: `isSameOriginUrl()` did not reject ASCII control characters on untrimmed `Origin`/`Referer` headers or embedded `http(s)` userinfo (`username`/`password`) / opaque `'null'` origins, and `x-requested-with` only rejected `\r`/`\n` after `.trim()`.
2. **`edgeHttp.ts` (`cookieCsrfGuard`)**: `cookieCsrfGuard()` only checked `\r`/`\n` on the custom CSRF header, did not check untrimmed `Origin`/`Referer` for full ASCII control characters (`\x00–\x1f`, `\x7f`), and accepted credentialed `http(s)` userinfo or opaque `'null'` origins.
3. **`viewInterop.ts` (`dedupeRenderResources`, `isSafeMediaQuery`)**: `norm()` trimmed `res.href` and `res.media` before checking ASCII control characters, allowing trailing/leading `\x0b`/`\x0c` values to survive sanitization.

## Decision

- Reuse shared `CONTROL_CHAR_RE` (and `HTTP_HIER_RE` in `edgeHttp.ts`) from `htmlInternals.ts` across `data.ts`, `edgeHttp.ts`, and `viewInterop.ts`.
- Reject untrimmed ASCII control characters, embedded `http(s)` userinfo, and opaque `'null'` origins in `data.ts` `isSameOriginUrl()` and `edgeHttp.ts` `cookieCsrfGuard()`, and check raw `x-requested-with` / custom CSRF headers against `CONTROL_CHAR_RE`.
- Reject untrimmed control-char `res.href` entries and drop untrimmed control-char `res.media` attributes before `norm()` trimming in `viewInterop.ts` `dedupeRenderResources()`.

## Verification

- Added `ADR-215` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts`.
- Verified via workspace/root tests, compatibility checks (including strict typechecks and browser ESM bundle budgets), docs check, strict lint/a11y/SEO/security audits, production build + smoke test, and `compile_applet` + `lint_applet`.
