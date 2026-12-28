# ADR-343: AI Server Runtime and Workflow Boundary Guards

- **Date:** `2026-12-28`
- **Status:** Accepted
- **Scope:** `src/valdevra/aiServerRuntime.ts`, `src/valdevra/workflow.ts`, `packages/server/src/server.test.ts`
- **Browser Core Bundle Impact:** `0 B` (`@valdevra/core` does not import either module)

## Context

Under **Master Engineering Directive V8.0**, a boundary-safety audit of `src/valdevra/aiServerRuntime.ts` and `src/valdevra/workflow.ts` identified malformed-input and control-character gaps:

1. **`src/valdevra/aiServerRuntime.ts`**
   - `createServerAiPlatform()` accepted arbitrary `options`, `release`, `auditLog`, `getProjects`, and `getHealthSummary` values without validating types or checking `release` for control characters.
   - `lookupProjectTool` assumed `options.getProjects()` always returned an array of well-formed records with string `name`/`target`/`region`/`id`, and `clusterHealthTool` accessed `summary.status` without checking that `summary` is a plain object.
   - The coordinator mock model handler indexed `req.messages[req.messages.length - 1]` without verifying `Array.isArray(req.messages)`, and `ai:health-probe` / `getStatus()` assumed `result.tools` was always an array when present.
   - `runTurn()` and `approveTurn()` did not reject non-object inputs, control characters in `userId`, `sessionId`, `ticketId`, or `reviewerId`, or non-string / oversized `note` values.
2. **`src/valdevra/workflow.ts`**
   - `defineWorkflowStep()` accessed `step.id.trim()` directly without verifying that `step` is a plain object with string `id` and function `run`.
   - `executeStepWithRetry()` executed malformed step objects directly without failing cleanly via `ValdevraWorkflowError('INVALID_STEP', ...)`.
   - `runSequential()`, `runParallel()`, `runLoop()`, `runBranch()`, and `createWorkflowEngine()` did not guard against non-array step/branch lists, non-object/array `options`, malformed `dependsOn` values, or blank/non-string `runId` values passed to `resume()` / `getCheckpoint()`.

## Decision

1. **`src/valdevra/aiServerRuntime.ts`**
   - Imported `CONTROL_CHAR_RE` from `htmlInternals.ts` and added `isPlainRecord()`, `normalizeAiIdentifier()`, and `MAX_SERVER_AI_NOTE_CHARS = 2_048`.
   - Validated `createServerAiPlatform()` options, `release` (trimmed and control-char free), `auditLog.record`, `getProjects`, and `getHealthSummary`; guarded `options.capabilities.register`.
   - Filtered `lookupProjectTool` records to plain objects and verified string fields before `.toLowerCase()`.
   - Guarded `clusterHealthTool` status extraction, `req.messages`, and `result.tools` with `isPlainRecord()` / `Array.isArray()`.
   - Hardened `runTurn()` and `approveTurn()` to validate plain-object inputs, normalize/reject control characters in `userId`, `sessionId`, `ticketId`, and `reviewerId`, and enforce string type + `2,048`-char bound on `note`. Multiline prompts remain supported.
2. **`src/valdevra/workflow.ts`**
   - Added `isPlainRecord()` and `assertValidStep()`, invoked by `defineWorkflowStep()`, `executeStepWithRetry()`, `runLoop()`, and `createWorkflowEngine()`.
   - Validated array inputs in `runSequential()`, `runParallel()`, `runBranch()`, and `createWorkflowEngine()`, and guarded `options`/`runOpts`/`resumeOpts` against arrays and non-objects.
   - Guarded `step.dependsOn` with `Array.isArray()` in both DAG validation and execution scheduling.
   - Validated non-empty string `runId` in `resume()` (throwing `INVALID_RUN_ID`) and `getCheckpoint()` (returning `null`).

## Verification

- Added regression test `ADR-343: aiServerRuntime and workflow enforce boundary guards on options, callbacks, identifiers, notes, and steps` in `packages/server/src/server.test.ts`.
- Synced analytics snapshots and tracking docs to `ADR-343` / `snap-0002-adr-343` (`334` ADRs, `566` workspace tests, `404` Markdown docs).
- `@valdevra/core` browser bundle overhead remains `0 B`.
