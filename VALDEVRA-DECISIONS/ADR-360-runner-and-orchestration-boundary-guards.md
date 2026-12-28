# ADR-360: Runner and Orchestration Agent Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Category:** AI Agent Runtime Hardening (`@valdevra/ai-agents`)
- **Directive:** Ultimate Master Engineering Directive V8.0

## Context

An audit of `src/valdevra/ai/agents/runner.ts` and `src/valdevra/ai/agents/orchestration.ts` identified boundary-validation, atomicity, and missing-property crash risks:

1. `createMemoryRunnerCheckpointStore()` accepted non-plain `options`, did not guard `ticketId` types on `get()`/`delete()`, and evicted the oldest valid checkpoint *before* verifying that the incoming checkpoint was structured-cloneable.
2. `createRunner()` accepted non-plain `config` or invalid root agents, skipped `Array.isArray(config.plugins)`, did not guard `rawEv`/`processed.actions?.approvalRequest` or `structuredClone(req.args)`, and did not validate `runAsync()`/`resumeAsync()` input shapes (including requiring boolean `approved`).
3. `SequentialAgent`, `ParallelAgent`, `LoopAgent`, `BranchAgent`, and `GraphAgent` accepted non-plain `options`, unvalidated `subAgents`/`branches`/`nodes`/`dependsOn` collections, and crashed on `ev.actions.escalate` when sub-agents yielded events missing `actions` or `null` entries.

## Decision

Harden both modules (zero `@valdevra/core` browser bundle impact) while reusing `isPlainObject()` from `runtimeInternals.ts`:

- **`src/valdevra/ai/agents/runner.ts`**:
  - Validate `options` in `createMemoryRunnerCheckpointStore()`, guard `ticketId` types, and validate + `structuredClone()` incoming checkpoints *before* LRU eviction.
  - Validate `config`, root `agent` (`runAsync`/`findAgent`), `appName`, `plugins`, and `plugin.onEvent` return values in `createRunner()`.
  - Guard `rawEv`, `processed.actions?.approvalRequest`, and `structuredClone(req.args)` in `executeFlow()`.
  - Validate `runAsync()` and `resumeAsync()` plain inputs, required string IDs, and boolean `approved`.
- **`src/valdevra/ai/agents/orchestration.ts`**:
  - Guard `deriveNextInputFromEvents()` and `deduplicateAgentsByName()` against non-array inputs and malformed items.
  - Validate `isPlainObject(options)`, array `subAgents`/`plugins`/`guardrails`/`branches`/`nodes`/`dependsOn`, and branch/graph node object shapes across all five workflow agent classes.
  - Guard `ev && typeof ev === 'object'` and `ev.actions?.escalate` in `SequentialAgent` and `LoopAgent`.

## Verification

- Added `@valdevra/ai-agents ADR-360: runner and orchestration agents guard malformed configs, checkpoints, and event shapes` to `packages/ai-agents/src/ai-agents.test.ts` (`587` workspace tests).
- Verified `VALDEVRA-DECISIONS/` ADR count (`351`), Markdown doc count (`421`), compatibility, workflows, workspace tests, docs check, applet compilation, and `tsc --noEmit`.
- Synced PRO Analytics snapshots and status docs to `snap-0002-adr-360`.
