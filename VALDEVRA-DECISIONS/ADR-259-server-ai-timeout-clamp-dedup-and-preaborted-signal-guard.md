# ADR-259: Server/AI Timeout Clamp Deduplication, Pre-Aborted Signal Timer Guard, and Fractional Test Timeout Flooring

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/middleware.ts`, `src/valdevra/testing.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/protocols/security.ts`, `src/valdevra/ai/protocols/mcp.ts`, `src/valdevra/ai/toolExecutor.ts`, `packages/core/src/core.test.ts`, `packages/ai-protocols/src/ai-protocols.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Following `ADR-258`, six additional inline `Math.min(2_147_483_647, Math.max(1, ...))` timer clamps remained across server middleware, the test runner, and the AI runtime/protocol packages. Auditing those sites surfaced two concrete behavioral defects:

1. **Dangling timer on pre-aborted external signal (`src/valdevra/ai/protocols/security.ts`)**: `combineAbortSignals(external, timeoutMs)` aborted `controller` synchronously when `external.aborted` was already `true`, yet still unconditionally scheduled a `setTimeout()` for `timeoutMs`.
2. **Unfloored fractional timeout formatting (`src/valdevra/testing.ts`)**: `runWithTimeout()` clamped `Math.min(2_147_483_647, Math.max(1, timeoutMs))` without flooring fractional milliseconds, unlike every other module's `sanitizeSafeTimeoutMs()` helper.

## Decision

1. **Skip redundant timer scheduling on already-aborted signals (`security.ts`)**: Guarded the `setTimeout()` block in `combineAbortSignals()` with `!controller.signal.aborted`.
2. **Shared `sanitizeSafeTimeoutMs()` reuse across all six modules**: Replaced the inline `2_147_483_647` timeout clamps in `src/valdevra/middleware.ts`, `src/valdevra/testing.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/protocols/security.ts`, `src/valdevra/ai/protocols/mcp.ts`, and `src/valdevra/ai/toolExecutor.ts` with `sanitizeSafeTimeoutMs()` from `src/valdevra/runtimeInternals.ts` (zero `node:*` imports, zero circular dependencies).
3. **Regression tests**: Added `ADR-259` tests in `packages/ai-protocols/src/ai-protocols.test.ts` (`combineAbortSignals` pre-aborted skip + `2_147_483_647` clamp) and `packages/core/src/core.test.ts` (`createTestSuite` fractional `15.9` → `15ms` flooring + `2_147_483_647` clamp).

## Consequences

- Calling `combineAbortSignals()` with a pre-aborted `AbortSignal` schedules zero timers.
- `runWithTimeout()` in `testing.ts` and all server/AI timeout guards share identical integer 32-bit timer clamping (`[1, 2_147_483_647]`).
- Workspace tests advance from `421` to **`423`** (`397` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `249` to **`250`** (`snap-0002-adr-259`, `320` verified Markdown files). External/manual gates remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
