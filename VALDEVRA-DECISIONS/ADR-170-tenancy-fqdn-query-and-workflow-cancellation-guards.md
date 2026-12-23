# ADR-170: Tenancy Region Cloning/FQDN/Query Guards & Workflow Cancellation Propagation

- **Date**: 2026-12-23
- **Status**: Accepted
- **Scope**: `src/valdevra/tenancy.ts`, `src/valdevra/workflow.ts`, `packages/server/src/server.test.ts`

## Context

Following `ADR-169`, an audit of multi-tenancy (`tenancy.ts`) and workflow orchestration (`workflow.ts`) surfaced six concrete edge cases:

1. `registerTenant()` returned a shallow copy with cloned `quotas` and `metadata`, but shared the internal `allowedRegions` array reference (unlike `listTenants()`).
2. `resolveTenantFromRequest()` did not strip trailing FQDN dots from `hostname` or `options.baseDomain` during subdomain resolution, causing `Host: acme.app.example.` to miss `baseDomain: 'app.example'`.
3. `resolveTenantFromRequest()` read `queryMap?.[queryParam]` on plain objects without an own-property check.
4. `executeStepWithRetry()` called `step.when(ctx)` before checking `ctx.signal.aborted`.
5. `runSequential()` and `runParallel()` returned `status: 'completed'` when aborted before running remaining steps (or with an empty step list in `runSequential()`).
6. `runBranch()` did not re-check `options.signal?.aborted` between async `branch.when()` predicates and mapped `WORKFLOW_CANCELLED` errors to `status: 'failed'` instead of `'cancelled'`.

## Decision

1. **Multi-Tenancy (`src/valdevra/tenancy.ts`)**
   - Clone `allowedRegions: [...record.allowedRegions]` in `registerTenant()`.
   - Strip trailing FQDN dot(s) from both `hostname` and `options.baseDomain` in subdomain matching.
   - Guard plain-object `queryMap` lookup with `Object.prototype.hasOwnProperty.call(queryMap, queryParam)`.

2. **Workflow Engine (`src/valdevra/workflow.ts`)**
   - Check `ctx.signal.aborted` at the start of `executeStepWithRetry()` before invoking `step.when(ctx)`.
   - Propagate `WORKFLOW_CANCELLED` in `runSequential()` and `runParallel()` whenever `controller.signal.aborted` is true upon exiting the execution loop without another error.
   - Re-check `options.signal?.aborted` before and after each `branch.when()` predicate in `runBranch()` and map `WORKFLOW_CANCELLED` errors to `'cancelled'` via a shared `buildCancelled()` helper.

## Verification

- Added `@valdevra/server ADR-170` regression test in `packages/server/src/server.test.ts`.
- Verified via `server.test.ts`, workspace tests, compatibility bundle budgets, docs check, strict typecheck, strict lint/a11y/SEO/security audits, production build/server check, and `compile_applet`/`lint_applet`.
