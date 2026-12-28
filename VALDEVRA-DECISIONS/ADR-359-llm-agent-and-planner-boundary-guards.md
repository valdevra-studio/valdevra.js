# ADR-359: LlmAgent and Planner Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Category:** AI Agent Runtime Hardening (`@valdevra/ai-agents`)
- **Directive:** Ultimate Master Engineering Directive V8.0

## Context

An audit of `src/valdevra/ai/agents/llmAgent.ts` and `src/valdevra/ai/agents/planner.ts` uncovered several boundary, resilience, and fail-closed safety gaps when callers or custom providers supply malformed inputs, non-object hook returns, or circular tool outputs:

1. `LlmAgent` accepted non-plain `options`, unvalidated `modelSpec` objects missing `generate()`, non-array `plugins`/`subAgents`/`guardrails`/`tools`/`historyEvents`, and non-string instruction/planner instruction returns (which crashed on `.trim()`).
2. `structuredClone(input)` was unguarded against non-cloneable messages; `guard.evaluateInput()` and `guard.evaluateOutput()` did not fail closed on `null`/non-object verdicts; `beforeModel` checked `'message' in hookOut` without confirming `hookOut` is a non-array object; streaming chunks, `adapter.capabilities`, `response.usage`, and planner returns lacked shape guards.
3. Under `skipSummarization`, `JSON.stringify(p.output)` threw on circular or `BigInt` tool outputs instead of reusing the existing `safeStringifyStateValue()` helper.
4. `createBuiltInPlanner()` and `createPlanReActPlanner()` did not validate `options`, `id`, `instruction`, `request.config`, or `response.message` shapes.

## Decision

Harden both modules (zero `@valdevra/core` browser bundle impact) while reusing `isPlainObject()` from `runtimeInternals.ts`:

- **`src/valdevra/ai/agents/llmAgent.ts`**:
  - Validate `isPlainObject(options)` in `LlmAgent` constructor and guard `subAgents`/`plugins`/`guardrails`/`tools`/`historyEvents` with `Array.isArray()`.
  - Validate `typeof modelSpec.generate === 'function'` in `resolveModelAdapter()` for non-array objects.
  - Guard `globalInstruction`, `instruction`, and `planner.buildPlanningInstruction` results with `typeof ... === 'string'`.
  - Wrap `structuredClone(input)` in `try/catch`, throwing `ValdevraAiError('INVALID_CONFIG', ...)`.
  - Fail closed with `GUARDRAIL_BLOCKED` when `evaluateInput()` or `evaluateOutput()` returns a non-object verdict.
  - Guard `pendingResumeToolCall`, `adapter.capabilities?.structuredOutput`, `planner.prepareRequest()`/`processResponse()`, `beforeModel`/`afterModel` plugin returns, streaming chunks, `response` object validity, and `response.usage` fallback.
  - Reuse `responseParts` for `outputSchema`/`outputKey` extraction and `safeStringifyStateValue(p.output)` in `skipSummarization` summary generation.
- **`src/valdevra/ai/agents/planner.ts`**:
  - Validate `options !== undefined && !isPlainObject(options)` in `createBuiltInPlanner()` and `createPlanReActPlanner()`, and normalize `id`, `reasoningEffort`, `instruction`, and `includeReasoningParts`.
  - Guard `request`/`request.config` in `prepareRequest()` and `response`/`response.message` in `processResponse()`.

## Verification

- Added `@valdevra/ai-agents ADR-359: LlmAgent and planners guard malformed inputs, hook returns, and circular skipSummarization output` to `packages/ai-agents/src/ai-agents.test.ts` (`586` workspace tests).
- Verified `VALDEVRA-DECISIONS/` ADR count (`350`), Markdown doc count (`420`), compatibility, workflows, workspace tests, docs check, applet compilation, and `tsc --noEmit`.
- Synced PRO Analytics snapshots and status docs to `snap-0002-adr-359`.
