# ADR-274: RFC 9111 Quoted `Cache-Control` Parsing, Zero-TTL Directives & CLI Preview `If-None-Match` Parity

- **Date:** 2026-12-26
- **Status:** Accepted & Verified

## Context

A follow-up RFC 9110/9111 audit of HTTP caching and conditional request handling found two gaps outside `@valdevra/core` (zero impact on the `@valdevra/core` `150.00 KB` gzip budget):

1. **`parseCacheControlDirectives()` (`src/valdevra/edgeHttp.ts`)**: Used a naive `header.toLowerCase().split(',')` returning a `Set<string>` of raw tokens. As a result:
   - Qualified directives such as `private="Set-Cookie, X-Custom"` and `no-cache="Authorization"` bypassed `cc.has('private')` / `cc.has('no-cache')` and were cached by `responseCache()`.
   - Zero-TTL variants such as `max-age = 0`, `max-age="0"`, `max-age=00`, and `s-maxage=0` bypassed `cc.has('max-age=0')` for both cacheability and request revalidation.
   - Control characters in `Cache-Control` headers were not explicitly bypassed.
   - `compressWebResponse()` used substring `.includes('no-transform')`, which falsely suppressed compression for quoted extension parameters such as `ext="no-transform"`.
2. **CLI preview static server (`src/valdevra/cli.ts`)**: Re-implemented `If-None-Match` matching with a naive `.split(',')` instead of reusing `matchesIfNoneMatch()` from `src/valdevra/ssr.ts` (which handles quoted commas and rejects ASCII control characters).

## Decision

1. Upgrade `parseCacheControlDirectives()` in `src/valdevra/edgeHttp.ts` to a quoted-string-aware RFC 9111 §5.2 `Map<string, string>` parser with `isZeroDeltaSeconds()`, and enforce `CONTROL_CHAR_RE` bypasses in `isResponseCacheable()` and the `responseCache()` request handler.
2. Switch `compressWebResponse()` to check `parseCacheControlDirectives(...).has('no-transform')` instead of substring matching.
3. Import and reuse `matchesIfNoneMatch()` from `./ssr.ts` in the `valdevra preview` static asset server (`src/valdevra/cli.ts`).
4. Add a regression test in `packages/server/src/server.test.ts`.

## Consequences

- `private="..."`, `no-cache="..."`, `max-age = 0`, `max-age="0"`, `max-age=00`, `s-maxage=0`, and control-character `Cache-Control` headers fail closed (`BYPASS`), while quoted extension values like `ext="no-store"` or `ext="no-transform"` no longer cause false positives.
- `valdevra preview` matches `If-None-Match` consistently with SSR, static assets, ISR, and storage downloads.
- Workspace test count increases from `444` to `445` (`417` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`), ADR count increases from `264` to `265`, and verified Markdown docs increase from `334` to `335`.
