# ADR-298: Zero Raw `Object.defineProperty` Across `src/valdevra/ai/` and Agent JSON Cycle Guard

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Values:** `LIGHTWEIGHT`, `PERFORMANCE`, `SECURE`, `STABILITY`

## Context

Following `ADR-296` and `ADR-297`, only `8` raw `Object.defineProperty(` blocks remained anywhere inside `src/valdevra/ai/` (`ai/agents/orchestration.ts` ×1, `ai/agents/session.ts` ×1, `ai/agents/llmAgent.ts` ×1, `ai/tools.ts` ×1, `ai/context.ts` ×3, `ai/toolExecutor.ts` ×1), and `sanitizeAgentJson()` in `src/valdevra/ai/agents/llmAgent.ts` relied solely on `depth > 32` instead of explicitly rejecting circular references with a `WeakSet`.

## Decision

1. **`src/valdevra/ai/agents/llmAgent.ts`:** Add a `WeakSet<object>` cycle guard (throwing `RangeError('Circular reference detected in agent JSON')` while keeping shared non-circular DAG references valid) to `sanitizeAgentJson()`, and replace its raw `Object.defineProperty` block with `setOwn`.
2. **`src/valdevra/ai/agents/orchestration.ts`:** Replace raw `Object.defineProperty(branchTexts, sub.name, ...)` with `setOwn`.
3. **`src/valdevra/ai/agents/session.ts`:** Replace duplicate `safeDefineSessionProp()` with `setOwn as safeDefineSessionProp` from `../../runtimeInternals.ts`.
4. **`src/valdevra/ai/tools.ts` (×1), `src/valdevra/ai/context.ts` (×3), and `src/valdevra/ai/toolExecutor.ts` (×1):** Replace all remaining raw `Object.defineProperty` blocks with `setOwn` from `../runtimeInternals.ts`, keeping explicit `UNSAFE_KEYS` filtering intact.

This eliminates all **`8`** remaining raw `Object.defineProperty(` blocks across `src/valdevra/ai/`, leaving **`0`** across the entire AI subsystem.

## Verification

- Added recursive invariant test in `packages/ai-agents/src/ai-agents.test.ts` verifying zero raw `Object.defineProperty(` across all non-test `.ts`/`.tsx` files under `src/valdevra/ai/` and verifying the `Circular reference detected in agent JSON` guard in `src/valdevra/ai/agents/llmAgent.ts`.
- Workspace suite grows to **`488`** tests (`459` core/server/packages + `24` react + `5` unified `@valdevra/valdevra`), **`289`** ADRs, and **`359`** Markdown docs.
