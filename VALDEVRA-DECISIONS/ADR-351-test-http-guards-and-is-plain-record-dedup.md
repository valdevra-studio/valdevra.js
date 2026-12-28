# ADR-351: `testHttp.ts` Boundary Guards & `isPlainRecord` DRY Consolidation

- **Status:** Accepted
- **Date:** 2026-12-28
- **Decision Drivers:** Correctness, fail-closed test-client validation, and DRY elimination of duplicate `isPlainRecord()` helpers under Master Engineering Directive V8.0 (zero `@valdevra/core` browser bundle impact — all modified files are outside `@valdevra/core`).

## Context

1. In `src/valdevra/testHttp.ts`, `structuralEqual()` did not distinguish `Error` instances or `ArrayBuffer.isView` typed arrays from plain objects; `buildFetchFromPipeline()` did not guard missing `result.response` or non-string header values; `createTestHttpClient()` and `request()` crashed on `null` options; `bearerToken` and `form` lacked strict type checks; and `expectHeader()`, `expectCookie()`, and `expectText()` did not validate argument types.
2. Nine non-core modules (`realtime.ts`, `repository.ts`, `tenancy.ts`, `storage.ts`, `rscClient.tsx`, `aiServerRuntime.ts`, `artifacts.ts`, `workflow.ts`, and `cloudArtifacts.ts`) each defined an identical copy of `isPlainRecord()` instead of reusing `isPlainObject()` from `src/valdevra/runtimeInternals.ts`. (`cli.ts` and `env.ts` perform stricter `Object.getPrototypeOf` checks and are intentionally left distinct.)

## Decision

1. **Harden `src/valdevra/testHttp.ts`:**
   - Reuse `isPlainObject()` from `src/valdevra/runtimeInternals.ts`.
   - Extend `structuralEqual()` to compare `Error` instances by `name`/`message` and `ArrayBuffer.isView` buffers by byte content.
   - Guard `buildFetchFromPipeline()` against missing `result.response` and non-string header values.
   - Guard `createTestHttpClient()`, `request()`, `bearerToken`, `form`, `expectHeader()`, `expectCookie()`, and `expectText()`.
2. **Consolidate 9 identical `isPlainRecord()` helpers:** Import `isPlainObject as isPlainRecord` from `./runtimeInternals.ts` in `realtime.ts`, `repository.ts`, `tenancy.ts`, `storage.ts`, `rscClient.tsx`, `aiServerRuntime.ts`, `artifacts.ts`, `workflow.ts`, and `cloudArtifacts.ts`.
3. **Regression test:** Added `ADR-351` test in `packages/server/src/server.test.ts`.

## Consequences

- Zero impact on `@valdevra/core` and `@valdevra/valdevra` browser bundle budgets.
- Workspace tests advance from `574` to `575`; total ADRs advance from `341` to `342`; verified Markdown docs advance from `411` to `412`.
- Analytics snapshots and status docs advance to `snap-0002-adr-351`.
- External/manual PRO release gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
