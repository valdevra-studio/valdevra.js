# ADR-263: `htmlInternals.ts` RFC/CSS Regex Consolidation and `registerHealthCheck()` Untrimmed Control-Char Guard

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/{htmlInternals,runtime,integrations,testHttp,view,viewProComponents,deployers,workflow,ai/tools,ai/models/resilience,ai/protocols/security}.ts`, `src/valdevra/rscClient.tsx`, `packages/core/src/core.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Following `ADR-262`, a repository-wide audit of security/RFC regex constants and inline `'__proto__'` guards uncovered one real runtime validation bypass plus duplicated stateless regexes and inline prototype-key checks:

1. **Untrimmed control-character bypass (`src/valdevra/runtime.ts:653`)**: `registerHealthCheck()` called `name.trim()` before running `CONTROL_CHAR_RE.test(normalized)`, allowing leading/trailing ASCII control characters such as `"db\n"`, `"\rdb"`, or `"\tdb"` to pass validation.
2. **Duplicated stateless RFC/CSS regexes**:
   - `HTTP_HEADER_TOKEN_RE` duplicated identically across `ai/models/resilience.ts`, `ai/protocols/security.ts`, and `integrations.ts`.
   - `CONTROL_CHAR_RE` duplicated in `rscClient.tsx` and `testHttp.ts` (`CONTROL_CHAR_TEST_HTTP_RE`).
   - `CSS_PROP_NAME_RE` and `UNSAFE_CSS_RE` duplicated identically between `view.ts` and `rscClient.tsx`.
3. **Inline 3-key prototype checks**: Five non-template call sites (`ai/tools.ts`, `deployers.ts`, `workflow.ts`, `viewProComponents.ts`, `runtime.ts`) still used inline `=== '__proto__' || === 'constructor' || === 'prototype'` checks.

## Decision

1. **Fix `registerHealthCheck()` (`src/valdevra/runtime.ts`)**: Reject `typeof name !== 'string' || CONTROL_CHAR_RE.test(name)` **before** calling `name.trim()`, reuse `UNSAFE_KEYS.has(normalized)`, and share a single error throw path.
2. **Export shared stateless regexes from `src/valdevra/htmlInternals.ts`**: Added `HTTP_HEADER_TOKEN_RE`, `CSS_PROP_NAME_RE`, and `UNSAFE_CSS_RE` and imported them across `ai/models/resilience.ts`, `ai/protocols/security.ts`, `integrations.ts`, `rscClient.tsx`, `testHttp.ts`, and `view.ts` (preserving `seoA11y.ts`'s `/g` `CONTROL_CHAR_GLOBAL_RE` and `codegen.ts`'s standalone template string).
3. **Reuse `UNSAFE_KEYS`, `own`, and `utf8`**: Consolidated the five non-template inline 3-key prototype checks (`ai/tools.ts`, `deployers.ts`, `workflow.ts`, `viewProComponents.ts`, `runtime.ts`) onto `UNSAFE_KEYS`, switched `jobs.ts` `matchesCronExpression()` to `own.call()`, and reused `utf8` in `config.ts` `buildZipArchive()` so `@valdevra/core` stays under its `153600 B` gzip budget (preserving standalone generated templates in `config.ts`, `openapi.ts`, and `codegen.ts`).
4. **Regression test**: Added `ADR-263` test in `packages/core/src/core.test.ts` verifying `registerHealthCheck()` rejects untrimmed control characters and unsafe keys while preserving valid trimmed names, and locking the single-owner regex and inline `'__proto__'` invariants.

## Consequences

- `registerHealthCheck()` now fails closed on untrimmed ASCII control characters.
- Eliminated 7 duplicate regex constants and 5 inline 3-key prototype checks with zero extra runtime dependencies or bundle overhead.
- Workspace tests advance from `426` to **`427`** (`401` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `253` to **`254`** (`snap-0002-adr-263`, `324` verified Markdown files). External/manual gates remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
