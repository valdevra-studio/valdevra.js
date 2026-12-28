# ADR-338: `testHttp` Structural Equality (`RegExp`/`Set`/`Map`), Array Input Guards & Cookie Value Hygiene

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/testHttp.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-337`, an audit of `src/valdevra/testHttp.ts` (outside the `@valdevra/core` browser bundle; `0 B` gzip impact) identified four concrete defects:

1. `structuralEqual()` only special-cased `Date` and arrays, causing `RegExp`, `Set`, and `Map` instances to fall through to plain-object key comparison where they behaved like empty `{}` objects (making `expectJson()` silently pass mismatched values).
2. `buildFetchFromPipeline()` iterated `Object.entries(result.response.headers)` without checking for non-object or array header bags.
3. `createTestHttpClient().request()` did not guard `options.query`, `defaultHeaders`/`options.headers`, or `options.cookies` against non-object/array inputs, and did not reject non-string or control-character cookie values in `options.cookies`.
4. `createTestHttpClient().setCookie()` validated control characters on cookie `name`, but did not validate `typeof name === 'string'`, `typeof value === 'string'`, or control characters in `value`, allowing malformed values to pollute the cookie jar and `getCookies()`.

## Decision

1. **`src/valdevra/testHttp.ts`**:
   - Handle `RegExp` (`source` and `flags`), `Set` (order-independent structural membership), and `Map` (order-independent structural key/value pairs) explicitly in `structuralEqual()`, preventing cross-type false positives with plain objects.
   - Guard `result.response.headers` in `buildFetchFromPipeline()` with `typeof === 'object' && !Array.isArray(...)`.
   - Guard `options.query`, `defaultHeaders`, `options.headers`, and `options.cookies` against `null`/non-object/array inputs, and reject non-string or control-character cookie values in `options.cookies` and `setCookie()`.
2. **Regression test**:
   - Add one test in `packages/server/src/server.test.ts` verifying `setCookie()` value hygiene, array `query`/`headers`/`cookies`/`response.headers` ignoring, and `expectJson()` rejection of mismatched `RegExp`/`Set`/`Map` expectations.

## Consequences

- `@valdevra/core` and `@valdevra/valdevra` browser bundle budgets are unchanged (`0 B` added to `@valdevra/core`).
- `testHttp` assertions no longer produce false positives for `RegExp`/`Set`/`Map` comparisons and reject malformed cookie values and array-shaped request/response metadata cleanly.
- Open external/manual gates (`gitAvailable: false`, `pnpm` unavailable locally, hosted Ubuntu CI, npm publish, Dependabot alert activation, live external providers, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra` vs `valdevra-studio` `repository.url` mismatch) remain unchanged.
