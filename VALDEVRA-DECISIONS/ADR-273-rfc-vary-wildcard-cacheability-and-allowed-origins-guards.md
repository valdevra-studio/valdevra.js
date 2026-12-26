# ADR-273: RFC 9110/9111 Multi-Token `Vary: *` Cacheability & `allowedOrigins` Control-Char Guards

- **Date:** 2026-12-26
- **Status:** Accepted & Verified

## Context

A follow-up audit of `src/valdevra/edgeHttp.ts`, `src/valdevra/middleware.ts`, and `src/valdevra/router.ts` identified three related RFC 9110/9111 `Vary` handling defects and one redirect allowlist gap:

1. **`responseCache` (`src/valdevra/edgeHttp.ts` `isResponseCacheable()`)**: Only checked `varyRaw === '*'`. A response carrying `Vary: Origin, *` or `Vary: *, Accept-Encoding` bypassed the check, had `*` silently stripped by `storeResponse()`, and was cached despite RFC 9111 §4.1 declaring any `Vary` field-value containing `*` uncacheable.
2. **`negotiateResponse()` & `compressWebResponse()` (`src/valdevra/edgeHttp.ts`)**: Both duplicated ad-hoc `Vary` append logic that only treated an exact `'*'` header as wildcard (producing malformed `Origin, *, Accept` / `Origin, *, Accept-Encoding`) and emitted leading commas (`', Accept'` / `', Accept-Encoding'`) when given empty/whitespace `Vary` headers.
3. **`isSafeRedirectTarget()` (`src/valdevra/router.ts`)**: Trimmed each `allowedOrigins` entry without checking `CONTROL_CHAR_RE` first, unlike the redirect target check above it.

## Decision

1. Move `appendVaryHeader()` from `src/valdevra/middleware.ts` into internal shared `src/valdevra/runtimeInternals.ts` (kept out of public package barrels) so `middleware.ts` and `edgeHttp.ts` share a single RFC 9110-compliant helper without adding public surface area.
2. In `src/valdevra/edgeHttp.ts`:
   - Update `isResponseCacheable()` to return `false` whenever any comma-separated `Vary` token trims to `'*'`.
   - Replace duplicate `Vary` append blocks in `negotiateResponse()` and `compressWebResponse()` with `appendVaryHeader()`.
3. In `src/valdevra/router.ts`:
   - Require `!CONTROL_CHAR_RE.test(o)` before `.trim()` on each `options.allowedOrigins` entry in `isSafeRedirectTarget()`.
4. Add regression tests in `packages/server/src/server.test.ts` and `packages/core/src/core.test.ts`.

## Consequences

- Multi-token `Vary: Origin, *` responses are never cached and normalize cleanly to `Vary: *` during content negotiation and edge compression.
- Empty/whitespace `Vary` headers never gain leading commas.
- `isSafeRedirectTarget()` ignores allowlist entries containing ASCII control characters.
- Workspace test count increases from `442` to `444` (`416` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`), ADR count increases from `263` to `264`, and verified Markdown docs increase from `333` to `334`.
