# ADR-361: Eval and Guardrails Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Category:** AI Evaluation & Safety Hardening (`@valdevra/ai-evals`)
- **Directive:** Ultimate Master Engineering Directive V8.0

## Context

An audit of `src/valdevra/ai/evals/eval.ts` and `src/valdevra/ai/evals/guardrails.ts` uncovered boundary-validation, string-iteration, and fail-closed safety gaps:

1. `eval.ts` accepted non-plain `dataset`, metric options, judge options, and `runAgentEvaluation()` inputs; `own.call(trace.finalState, key)` crashed when `finalState` was `null`; non-array `expectedToolTrajectory`/`expectedContains`/`events`/`turns` were not guarded; and malformed metric returns were not skipped safely.
2. `guardrails.ts` accepted non-plain options across `createPiiRedactionGuardrail()`, `createPromptInjectionGuardrail()`, `createTopicSafetyGuardrail()`, and `createLengthLimitGuardrail()`, did not reject non-array `blockedTerms` (allowing string iteration), accessed `message.parts` / `response.message.parts` directly without null guards, and `composeGuardrails()` did not fail closed when a composed guardrail returned `null` or a non-object verdict.

## Decision

Harden both modules (zero `@valdevra/core` browser bundle impact) while reusing `isPlainObject()` from `runtimeInternals.ts`:

- **`src/valdevra/ai/evals/eval.ts`**:
  - Validate `defineEvalDataset()`, `createLlmJudgeMetric()`, and `runAgentEvaluation()` plain-object/array/function contracts.
  - Guard `extractObservedToolTrajectory()`, `evaluateTrajectory()`, `toolTrajectoryMatchMetric()`, `responseContainsMetric()`, `tokenSimilarityMetric()`, and `stateAssertionMetric()` against non-array collections, non-string terms/text, and non-plain `expectedState`/`finalState`.
  - Guard `evalCase`, `turns`, `res.events`, `res.state`, `res.usage`, and metric return objects inside `runAgentEvaluation()`.
- **`src/valdevra/ai/evals/guardrails.ts`**:
  - Validate `options` across all four guardrail factories, filter `rules`/`patterns`/`blockedTerms` entries (requiring an array for `blockedTerms`), and guard `message?.parts` / `response?.message?.parts`.
  - Guard `composeGuardrails()` against non-array/null entries and fail closed (`{ allowed: false, ... }`) when any composed `evaluateInput()`, `evaluateOutput()`, or `evaluateToolCall()` returns a non-object verdict.

## Verification

- Added `@valdevra/ai-evals ADR-361: evals and guardrails guard malformed inputs and fail closed on invalid composed verdicts` to `packages/ai-evals/src/ai-evals.test.ts` (`588` workspace tests).
- Verified `VALDEVRA-DECISIONS/` ADR count (`352`), Markdown doc count (`422`), compatibility, workflows, workspace tests, docs check, applet compilation, and `tsc --noEmit`.
- Synced PRO Analytics snapshots and status docs to `snap-0002-adr-361`.
