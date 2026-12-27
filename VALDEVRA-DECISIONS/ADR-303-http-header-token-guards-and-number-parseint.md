# ADR-303: Outbound/Inbound HTTP Header Token Guards (`rscClient`, `testHttp`, `adapters`) & `Number.parseInt` Consistency

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `SECURE`, `STABILITY`, `LIGHTWEIGHT`, `PERFORMANCE`

## Context

Under **Master Engineering Directive V8.0**, a cross-repository scan of `headers.set()`, `Object.assign()`, `eval`/`innerHTML` sinks, `atob`/`btoa`, dynamic `new RegExp()`, and bare `parseInt()` outside `@valdevra/core` (zero impact on the browser ESM gzip budget) confirmed zero `eval`/`new Function`/unguarded `innerHTML` sinks and surfaced three HTTP header boundary gaps plus one consistency item:

1. **`src/valdevra/rscClient.tsx` (`callRscAction`):** Checked `CONTROL_CHAR_RE` and `UNSAFE_FLIGHT_KEYS`, but did not validate `cleanKey` against RFC 9110 `HTTP_HEADER_TOKEN_RE`, allowing invalid header names to throw an uncaught `TypeError` in `new Headers().set()` instead of returning a structured `{ ok: false, actionId, error }` result.
2. **`src/valdevra/testHttp.ts` (`createTestHttpClient`):** Passed `defaultHeaders` and `options.headers` straight into `headers.set()` without `HTTP_HEADER_TOKEN_RE`, `CONTROL_CHAR_TEST_HTTP_RE`, non-string, or `UNSAFE_TEST_HTTP_KEYS` guards (unlike `bearerToken`), and `setCookie` only rejected `\r\n\0` instead of all ASCII control characters.
3. **`src/valdevra/adapters.ts` (`createNodeHttpRequestListener`):** Did not proactively skip `UNSAFE_KEYS` or `CONTROL_CHAR_RE` header values before `headers.set()`, duplicated the `CONTROL_CHAR_RE.test(rawHost)` check after trimming `untrimmedHost`, and duplicated the SQL `BEGIN`/`COMMIT`/`ROLLBACK` lifecycle across `wrapQueryExecutor` and `adaptSqlPool`.
4. **`src/valdevra/ai/protocols/security.ts` (`hexGroupsToIpv4`):** Used bare `parseInt()` instead of `Number.parseInt()` used throughout the rest of the codebase.

## Decision

1. **`src/valdevra/rscClient.tsx`:** Import `HTTP_HEADER_TOKEN_RE` from `./htmlInternals.ts` and return `{ ok: false, actionId, error }` when a custom header name fails RFC 9110 token validation.
2. **`src/valdevra/testHttp.ts`:** Import `HTTP_HEADER_TOKEN_RE`, validate both `clientOptions.defaultHeaders` and `options.headers` in a single loop (`UNSAFE_TEST_HTTP_KEYS`, `HTTP_HEADER_TOKEN_RE`, `CONTROL_CHAR_TEST_HTTP_RE`, and string type check), deduplicate the cookie key guard, and enforce `CONTROL_CHAR_TEST_HTTP_RE` in `setCookie()`.
3. **`src/valdevra/adapters.ts`:** Proactively skip `UNSAFE_KEYS` and `CONTROL_CHAR_RE` header values before `try { headers.set(k, joined); } catch {}` (letting WebIDL `Headers.set` enforce RFC 9110 token syntax without pulling `HTTP_HEADER_TOKEN_RE` into the `@valdevra/core` browser ESM gzip budget), drop the redundant `rawHost` control-char check, and extract shared `runSqlTx()` for `wrapQueryExecutor` and `adaptSqlPool`.
4. **`src/valdevra/ai/protocols/security.ts`:** Switch bare `parseInt()` calls in `hexGroupsToIpv4()` to `Number.parseInt()`.

## Verification

- Added regression tests in `packages/react/src/react.test.tsx` (`callRscAction` invalid header token handling) and `packages/server/src/server.test.ts` (`testHttp` invalid/control-char header rejection, `adapters` `createNodeHttpRequestListener` filtering, and `ai/protocols/security.ts` `Number.parseInt` invariant).
- Workspace suite reaches **`496`** tests (`465` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), **`294`** ADRs, and **`364`** Markdown docs.
