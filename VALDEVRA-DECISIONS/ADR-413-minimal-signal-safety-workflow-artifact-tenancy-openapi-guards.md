# ADR-413: Minimal AbortSignal Safety, Core Bundle Deduplication & Workflow/Artifact/Tenancy/OpenAPI/Scheduler Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-31
- **Release:** `1.1.2` (prepared source release)

## Context
During a full verification and deep codebase audit under **Master Engineering Directive V8.0** (`Node.js v22.24.0`, `npm 10.9.9`, `yarn@1.22.22`, `bun@1.4.5`):

1. **`@valdevra/core` AbortSignal stub safety & bundle headroom:**
   - `src/valdevra/router.ts` (`runDedupedLoaders()`) allocated a dead no-op `onCallerAbort` callback and attached/detached it on `abortSignal`, adding dead bundle bytes while throwing on minimal `{ aborted }` signal stubs.
   - `src/valdevra/view.ts` (`renderViewToStream()`), `src/valdevra/viewInterop.ts` (`runViewTransition()`), and `src/valdevra/governance.ts` (`createCapabilityRegistry().invoke()`) called raw `.addEventListener('abort', ...)` / `.removeEventListener(...)` instead of the shared `bindAbortSignal()` helper in `src/valdevra/runtimeInternals.ts`, causing `TypeError`s on minimal `{ aborted }` signal objects lacking DOM `EventTarget` methods.
2. **Typed `ValdevraWorkflowError` & signal boundaries in `src/valdevra/workflow.ts`:**
   - `createWorkflowEngine()` did not validate non-empty string `options.name`, and `runSequential`, `runParallel`, `runLoop`, `runBranch`, and `engine.run()` passed unvalidated `initialState` directly to `structuredClone()`, throwing uncaught `DOMException` or accepting primitives/`null` instead of raising `ValdevraWorkflowError('INVALID_WORKFLOW', ...)`.
   - `runWithTimeoutAndAbort()`, `linkAbortSignal()`, and `sleepWithAbort()` duplicated raw `.addEventListener` / `.removeEventListener` logic instead of reusing `bindAbortSignal()`.
3. **Control-character, quota, OpenAPI & scheduler normalization gaps:**
   - `src/valdevra/artifacts.ts` (`save()`) did not check `contentType` or `sessionId` against `CONTROL_CHAR_RE`, `load()` interpolated `actorId` without `toSafeString()`, and `computeSha256Hex()` duplicated `bytesToHex()` from `runtimeInternals.ts`.
   - `src/valdevra/tenancy.ts` (`registerTenant()`) accepted `NaN`, `Infinity`, or negative quota numbers; `resolveTenantFromRequest()` did not validate `pathPrefix` control characters or trim-empty values; and `scopeWhereByTenant()` lacked a `typeof tenantField === 'string' && tenantField.trim()` guard.
   - `src/valdevra/openapi.ts` (`generateOpenApiSpec()`) used raw `ep.id` (allowing blank/undefined schema keys) and failed to enforce finite integer `100..599` HTTP `statusCode` bounds or `205 Reset Content` descriptions alongside `generateTypeScriptClient()` parity.
   - `src/valdevra/jobs.ts` (`createScheduler().schedule()`) persisted untrimmed cron expressions in `scheduleLabel` and `cronExpr`.

## Decision
1. Remove the dead `onCallerAbort` listener in `src/valdevra/router.ts` (`runDedupedLoaders()`) and adopt shared `bindAbortSignal()` in `src/valdevra/view.ts`, `src/valdevra/viewInterop.ts`, `src/valdevra/governance.ts`, and `src/valdevra/workflow.ts` (reducing `@valdevra/core` browser ESM size to `~149.87 KB` gzip under its `153,600 B` ceiling).
2. Add `cloneWorkflowState()` and validate `createWorkflowEngine()` non-empty `options.name` in `src/valdevra/workflow.ts` so invalid/non-cloneable `initialState` throws typed `ValdevraWorkflowError('INVALID_WORKFLOW', ...)`.
3. Harden `src/valdevra/artifacts.ts` (`CONTROL_CHAR_RE` validation and trimming for `contentType`/`sessionId`, `toSafeString(actorId)` in `load()`, reuse of `bytesToHex()`), `src/valdevra/tenancy.ts` (finite non-negative quota sanitization preserving `0`, `pathPrefix` control-char/blank guards, string `tenantField` guard), `src/valdevra/openapi.ts` (`endpoint${epIndex}` ID fallback, integer `100..599` `statusCode` validation with `205 Reset Content` support, sanitized `summary`/`description`/`tags`), and `src/valdevra/jobs.ts` (`cleanCron` trimming).
4. Add `ADR-413` regression tests in `packages/core/src/core.test.ts` and `packages/server/src/server.test.ts` (`630 -> 632` workspace tests) and sync analytics snapshot defaults (`ADR-413`, `404` ADRs, `632` workspace tests), `scripts/test-production-server.mjs`, and `VALDEVRA-IMPLEMENTATION-STATUS.md`.

## Verification
- Verified with `npm run release:dry-run` (all package builds, `71/71` root tests, `632/632` workspace tests, `53/53` compatibility checks including `@valdevra/core` browser ESM gzip budget `<= 153,600 B`, `pack:check` across npm/Yarn/Bun, `build`, `build:server`, `test:production-server`, `docs:check`, `workflows:check`, and strict CLI `lint` + `audit a11y/seo/security`), `node scripts/publish-packages.mjs --dry-run`, `npm run typecheck:strict`, `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, no live external provider/DB credentials, `hostedCiVerified=false`, `npmPublished=false`.
