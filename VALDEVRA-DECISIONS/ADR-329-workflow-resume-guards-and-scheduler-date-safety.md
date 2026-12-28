# ADR-329: Workflow Resume State/Checkpoint Guards & Scheduler Date/Mid-Tick Safety

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact (`workflow.ts` and `jobs.ts` ship via `@valdevra/server` and `@valdevra/valdevra/server`)

## Context

A follow-up reliability audit of workflow resumption and cron/interval scheduling found two concrete edge cases:

1. `src/valdevra/workflow.ts`:
   - `ADR-326` added `!Array.isArray(patch)` at the call site in `executeStepWithRetry()`, leaving `assignSafeStatePatch()` itself open to arrays when called by `resume(runId, { patchState })`. Passing an array `patchState` copied numeric index keys (`"0"`, `"1"`, ...) into resumed workflow state.
   - `resume()` assumed deserialized checkpoints from custom stores always had a plain object `state` and iterable `completedStepIds`, `skippedStepIds`, and `events` arrays, causing raw `TypeError` failures on corrupted checkpoints.
2. `src/valdevra/jobs.ts`:
   - `createScheduler().runNow()` did not validate `now` as a valid finite `Date` (unlike `tick()`). Passing an invalid `Date` wrote `task.lastRunAt = NaN`, permanently wedging interval tasks on every future `tick()` because `nowMs - NaN >= intervalMs` evaluates to `false`.
   - `createScheduler().tick()` did not verify `now instanceof Date` or re-check `tasks.get(task.name) === task` after awaiting earlier async tasks in the same tick, allowing unscheduled or replaced tasks to still run.

## Decision

1. Move `!Array.isArray(patch)` inside `assignSafeStatePatch()` so both `executeStepWithRetry()` and `resume()` share a single guard.
2. In `workflow.resume()`, reject non-object or array `cp.state` with `ValdevraWorkflowError('INVALID_CHECKPOINT', ...)` and normalize `completedStepIds`, `skippedStepIds`, and `events` via `Array.isArray(...)` (filtering step IDs to strings).
3. Validate `now instanceof Date` and `Number.isFinite(now.getTime())` in both `createScheduler().runNow()` and `tick()`, and skip any task where `tasks.get(task.name) !== task` inside `tick()`.

## Verification

- Added 1 regression test (`ADR-329`) to `packages/server/src/server.test.ts`.
- Verified `550` workspace tests (`519` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `320` ADR files, and `390` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
