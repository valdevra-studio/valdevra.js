# ADR-261: Final `MAX_SAFE_TIMER_MS` Consolidation and Runner Pre-Aborted Signal Guard

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/{realtime,streaming,workflow,rsc,jobs,ai/agents/runner}.ts`, `packages/ai-agents/src/ai-agents.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Completing the repository-wide timer-constant consolidation started in `ADR-258`–`ADR-260`, six final modules still defined local `2_147_483_647` constants (`MAX_SAFE_RT_TIMER_MS`, `MAX_STREAM_TIMEOUT_MS`, `MAX_SAFE_WF_TIMER_MS`, `MAX_RSC_TIMEOUT_MS`, `MAX_SAFE_QUEUE_TIMER_MS`, and a local `MAX_SAFE_TIMER_MS` in `ai/agents/runner.ts`). Auditing their teardown paths also surfaced a concrete timer leak matching the `ADR-259` protocol bug:

1. **Dangling timeout timer on pre-aborted runner signal (`src/valdevra/ai/agents/runner.ts`)**: `combineSignals(external, timeoutMs)` synchronously aborted `controller` when `external.aborted` was already `true`, yet still unconditionally scheduled a `setTimeout()` for `timeoutMs`.

## Decision

1. **Skip timer scheduling on pre-aborted runner signals (`ai/agents/runner.ts`)**: Guarded the `setTimeout()` block with `!controller.signal.aborted` and replaced the inline clamp with `sanitizeSafeTimeoutMs(timeoutMs, 1, 1)`.
2. **Consolidate all six remaining local timer constants onto `runtimeInternals.ts`**: Removed `MAX_SAFE_RT_TIMER_MS`, `MAX_STREAM_TIMEOUT_MS`, `MAX_SAFE_WF_TIMER_MS`, `MAX_RSC_TIMEOUT_MS`, `MAX_SAFE_QUEUE_TIMER_MS`, and the duplicate `MAX_SAFE_TIMER_MS` in `ai/agents/runner.ts`, importing `MAX_SAFE_TIMER_MS` / `sanitizeSafeTimeoutMs` from `src/valdevra/runtimeInternals.ts`.
3. **Regression test**: Added `ADR-261` test in `packages/ai-agents/src/ai-agents.test.ts` verifying `createRunner().run()` schedules zero timers when `runConfig.signal` is pre-aborted and clamps oversized `runConfig.timeoutMs` (`9_999_999_999.8`) to `2_147_483_647`.

## Consequences

- `src/valdevra/runtimeInternals.ts` is now the **sole** definition of `MAX_SAFE_TIMER_MS` (`2_147_483_647`) across all of `src/valdevra/` (the only remaining `2147483647` literal is a CSS `z-index` in `compiler.ts:2892`).
- `createRunner().run()` never schedules a redundant timer when passed an already-aborted `runConfig.signal`.
- Workspace tests advance from `424` to **`425`** (`399` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `251` to **`252`** (`snap-0002-adr-261`, `322` verified Markdown files). External/manual gates remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
