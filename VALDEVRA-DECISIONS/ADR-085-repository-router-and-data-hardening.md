# ADR-085: Repository, Router & Data Action Hardening

- **Status**: Accepted
- **Date**: 2026-12-21
- **Scope**: `src/valdevra/repository.ts`, `src/valdevra/router.ts`, `src/valdevra/data.ts`, `packages/core/src/core.test.ts` (Phase 88), `packages/server/src/server.test.ts` (Phase 82)

## Context

Continuing the systematic framework verification audit beyond `ADR-084` across `repository.ts`, `router.ts`, and `data.ts` identified concrete security, correctness, and consistency defects:

1. **Repository range matching, pagination projection & BigInt safety (`repository.ts`)**:
   - `matchesWhere()` coerced both sides of `gt`/`gte`/`lt`/`lte` with `Number(...)`, turning string and ISO-date comparisons (including string-cursor `paginate()`) into `NaN` comparisons that silently returned zero rows.
   - `compareFieldValues()` sorted strings with `localeCompare`, which could disagree with code-unit SQL `ORDER BY` semantics and range operators on mixed-case cursors.
   - `aggregate()` passed raw group values into `JSON.stringify(keyParts)`, throwing `TypeError` when grouping by `BigInt` columns.
   - `paginate()` applied `state.select` to generated SQL but returned unprojected full rows in memory.
   - `paginateOn()` did not call `assertSafeIdentifier()` explicitly on `cursorField` before compiling SQL (unlike `paginate()`).
2. **Router open-redirect, cache epoch, cycle guard & CSRF checks (`router.ts`)**:
   - `isSafeRedirectTarget()` blocked `//` and `\\` but missed `/\` (slash-backslash open redirects resolved cross-origin by WHATWG URL parsers) and ASCII control characters beyond `\r`, `\n`, `\0`.
   - `bindBrowserRouter()`'s `extractInternalTarget()` similarly did not pass `/\` hrefs through its origin check.
   - `invalidatePrefetch()` (full clear) and `executeAction()` cleared `prefetchCache` without incrementing `cacheEpochs`, allowing in-flight SWR background revalidations to repopulate stale entries after invalidation.
   - `onBeforeNavigate` redirect handling in `navigate()` lacked the `visited`/depth cycle check used by declarative, middleware, and guard redirects.
   - `createRouteRequestHandler()` compared `origin` directly against raw `x-forwarded-host`/`host` (without splitting comma-separated proxy chains or lowercasing) and let `x-requested-with` bypass a cross-origin `Referer` when `Origin` was absent.
3. **Server action CSRF bypass & tag normalization (`data.ts`)**:
   - In `createActionHandler()`, omitting `options.csrfManager` defaulted `tokenOk` to `true`, turning `(!originOk && !tokenOk)` into `false` and completely bypassing cross-origin `Origin`/`Referer` CSRF rejection.
   - Even when `options.csrfManager` was configured, a cross-origin `Origin`/`Referer` could pass if paired with a valid token.
   - `createActionRegistry().execute()` did not trim or skip empty strings from `rawResult.revalidatedTags`.

## Decisions

1. In `repository.ts`: add `matchesRangeOp()` supporting `Date` (including ISO strings), `string` (code-unit ordering), `bigint`, and finite numeric comparisons; align `compareFieldValues()` with `Date`/`bigint`/code-unit semantics; serialize `BigInt` group keys safely in `aggregate()`; apply `state.select` projection in `paginate()`; and validate `cursorField` via `assertSafeIdentifier()` in `paginateOn()`.
2. In `router.ts`: reject `/\` and control chars (`\x00-\x1f`, `\x7f`) and verify relative targets stay on a synthetic same-origin base in `isSafeRedirectTarget()` (and route `/\` through origin checking in `bindBrowserRouter()`); introduce `clearAllCache()` to bump `cacheEpochs` before clearing in `invalidatePrefetch()` and `executeAction()`; add redirect cycle/depth detection to `onBeforeNavigate` redirects; and normalize proxy host headers and validate `Referer` before falling back to `x-requested-with` in `createRouteRequestHandler()`.
3. In `data.ts`: enforce `!originOk` when `options.csrfManager` is omitted, enforce `!tokenOk || (hasOriginOrReferer && !originOk)` when `options.csrfManager` is provided, and trim/skip empty strings in `rawResult.revalidatedTags`.

## Consequences

- In-memory repository range queries, string/date cursor pagination, `select()` projections, and `BigInt` aggregations match SQL semantics cleanly.
- Router redirects resist `/\` and control-char open redirects, `onBeforeNavigate` loops fail cleanly instead of overflowing the stack, and full cache clears prevent stale SWR repopulation.
- Server actions enforce origin/referer CSRF protection reliably whether or not a token manager is configured, and return clean normalized `revalidatedTags`.
