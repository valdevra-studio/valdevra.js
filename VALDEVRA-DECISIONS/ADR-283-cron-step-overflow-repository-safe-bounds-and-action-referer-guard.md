# ADR-283: Safe-Integer Cron Steps, Repository SQL/Query/Pagination Bounds & Action Referer Userinfo Guard

- **Status:** Accepted
- **Date:** 2026-12-27
- **Domains:** `DOM-10` (Data & Repository), `DOM-13` (Background Jobs & Scheduler), `DOM-18` (Server Actions & Forms)
- **Related ADRs:** `ADR-281`, `ADR-282`

## Context

A targeted audit of integer boundary checks and redirect origin handling uncovered three hardening gaps:

1. **Cron step overflow (`src/valdevra/jobs.ts`)**: `matchCronField()` accepted non-safe-integer step values (such as `*/9007199254740992` or `*/${'9'.repeat(400)}`), and `validateCronFieldSyntax()` only validated basic numeric syntax without enforcing `/^\d+$/` plus safe-integer bounds (`Number.isSafeInteger(step) && step > 0`).
2. **Repository unsafe-integer SQL/query/pagination bounds (`src/valdevra/repository.ts`)**: `compileSqlQuery()`, `compileAggregateSql()`, `query().limit()`, `query().offset()`, `query().paginate()`, and `query().paginateOn()` only checked finiteness rather than safe-integer bounds. Values like `1e20` or `Number.MAX_SAFE_INTEGER` (where `paginate` computes `pageLimit + 1`) could silently overflow precision.
3. **Server action `Referer` fallback userinfo check (`src/valdevra/data.ts`)**: When falling back to `Referer` on non-JSON form submissions without an explicit `redirectTo`, `createActionHandler()` did not reuse the module's existing `isSameOriginUrl()` helper, leaving a duplicated check missing explicit `username`/`password` rejection and `origin !== 'null'` guarding.

## Decision

1. **`src/valdevra/jobs.ts`**:
   - Reject `!Number.isSafeInteger(step) || step <= 0` in `matchCronField()`.
   - Reject `!/^\d+$/.test(stepPart) || !Number.isSafeInteger(stepNum) || stepNum <= 0` in `validateCronFieldSyntax()`.
2. **`src/valdevra/repository.ts`**:
   - Introduce internal `safeSqlBound(value, label, min = 0, max = Number.MAX_SAFE_INTEGER, repoErr = false)` consolidating all `7` `limit`/`offset`/`paginate`/`paginateOn` bound checks.
   - Throw `Error` (or `ValdevraRepositoryError('INVALID_QUERY', ...)` when `repoErr` is `true`) with message `` `${label} must be a finite safe integer` `` so both legacy `/finite/i` and new `/safe integer/i` contracts remain satisfied.
   - Clamp `paginate()`/`paginateOn()` `max` to `Number.MAX_SAFE_INTEGER - 1` so `pageLimit + 1` stays within safe-integer precision.
   - Reuse shared `own` and `setOwn` from `runtimeInternals.ts` in `repository.ts`, `staticRender.ts`, and `rsc.ts` to remove duplicate prototype-safety boilerplate.
3. **`src/valdevra/data.ts`**:
   - Reuse existing `isSameOriginUrl(ref, url.origin.toLowerCase())` for the `createActionHandler()` form-redirect `Referer` fallback, rejecting embedded userinfo (`username`/`password`), `'null'` origins, and control characters while shrinking the `@valdevra/core` browser ESM bundle below its `153,600 B` gzip budget.

## Verification

- Added regression test `ADR-283: cron step overflow, repository safe-integer limit/offset/paginate bounds, and action referer userinfo guard` in `packages/server/src/server.test.ts` (`149/149` server tests pass).
- Verified `npm run test:compatibility` (`53/53` compatibility checks, strict TypeScript typecheck, declarations, and `@valdevra/core` browser ESM gzip budget).
- Verified full workspace, root, docs, workflow, production HTTP smoke, `compile_applet`, and `lint_applet` checks; synced snapshot/docs to `snap-0002-adr-283` (`274` ADRs, `458` workspace tests, `344` Markdown docs).
