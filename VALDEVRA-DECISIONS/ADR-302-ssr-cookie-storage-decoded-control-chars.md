# ADR-302: Decoded ASCII Control-Character Rejection in SSR, Cookies, `testHttp`, Storage HTTP, and Starter Template

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `SECURE`, `STABILITY`, `LIGHTWEIGHT`, `PERFORMANCE`

## Context

Completing the post-decode ASCII control-character (`\x00-\x1f\x7f`) audit across non-core HTTP/SSR/storage boundaries started in `ADR-301` under **Master Engineering Directive V8.0** (zero impact on the `@valdevra/core` `153,600 B` browser ESM gzip budget), five remaining gaps accepted percent-encoded control characters after `decodeURIComponent()`:

1. **`src/valdevra/ssr.ts` (`safeDecodeSegment`):** Returned decoded route params, wildcards, and query keys/values without checking `CONTROL_CHAR_RE`.
2. **`src/valdevra/edgeHttp.ts` (`parseCookies`):** Checked `CONTROL_CHAR_RE` only on the raw cookie pair before `decodeURIComponent(val)`, allowing percent-encoded CRLF/NUL values (`a=x%0d%0ay`) through.
3. **`src/valdevra/testHttp.ts` (`parseSetCookiePair`):** Checked `CONTROL_CHAR_TEST_HTTP_RE` only on the raw `Set-Cookie` header line before `decodeURIComponent(rawVal)`.
4. **`src/valdevra/storage.ts` (`createHttpHandler`):** Did not reject ASCII control characters in decoded `pathTail` or `key` query parameter before token verification / key matching.
5. **`src/valdevra/config.ts` (generated `parseCookies` starter template):** Skipped neither raw nor decoded ASCII control characters.

*(Note: `src/valdevra/tenancy.ts` already rejects control characters on `candidate` post-decode, and `src/valdevra/i18n.ts` allowlists decoded values through `matchSupportedLocale()`.)*

## Decision

1. **`src/valdevra/ssr.ts`:** Return `null` from `safeDecodeSegment()` when `CONTROL_CHAR_RE.test(decoded)` matches (protecting all query, wildcard, and named parameter callers uniformly).
2. **`src/valdevra/edgeHttp.ts`:** Skip cookie entries whose decoded value matches `CONTROL_CHAR_RE` (preserving valid decoding and malformed `%` fallback).
3. **`src/valdevra/testHttp.ts`:** Return `null` from `parseSetCookiePair()` when the decoded cookie value matches `CONTROL_CHAR_TEST_HTTP_RE`.
4. **`src/valdevra/storage.ts`:** Return `400 INVALID_KEY` immediately in `createHttpHandler()` when `CONTROL_CHAR_RE` matches either decoded `pathTail` or `keyQuery`.
5. **`src/valdevra/config.ts`:** Filter ASCII control characters both before and after `decodeURIComponent()` in the generated starter template `parseCookies()`.

## Verification

- Added regression test in `packages/server/src/server.test.ts` covering SSR `compileAppRoutes` param rejection & query filtering, `edgeHttp` `parseCookies`, `testHttp` `createTestHttpClient` `Set-Cookie` filtering, `storage` `createHttpHandler` `400 INVALID_KEY` responses, and `config.ts` starter template verification.
- Workspace suite reaches **`494`** tests (`464` core/server/packages + `25` react + `5` unified `@valdevra/valdevra`), **`293`** ADRs, and **`363`** Markdown docs.
