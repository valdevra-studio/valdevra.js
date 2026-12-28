# ADR-366: AI Types, Models, and Agents Boundary Guards

- **Date**: 2026-12-28
- **Status**: Accepted (`VERIFIED` locally; hosted/external gates remain open)
- **Scope**: `src/valdevra/ai/types.ts`, `src/valdevra/ai/models.ts`, `src/valdevra/ai/agents.ts`, `packages/ai-core/src/ai-core.test.ts`

## Context

An audit of `src/valdevra/ai/types.ts`, `src/valdevra/ai/models.ts`, and `src/valdevra/ai/agents.ts` completed the boundary review across `src/valdevra/ai/*.ts` (zero `@valdevra/core` browser bundle impact):

1. `createTextMessage()` spread `extra` directly over `role`/`parts` and copied `metadata` without filtering `UNSAFE_KEYS`; `mergeAiUsage()` allowed non-finite/negative values to produce `NaN`/`Infinity`/`-0` or throw on `null` base usage.
2. `estimateModelCostUsd()` propagated `NaN`/negative rates and tokens; `createModelRegistry()` and `createMockModel()` lacked guards for non-object adapters/options, non-array `aliases`/`fallbackModels`/`responses`, non-string model IDs, and missing `request.messages`.
3. `BaseAgent`, `sortPluginsByPriority()`, `defineAgent()`, `defineAiPlugin()`, `createLoggingAiPlugin()`, `createSimpleTextAgent()`, and `createAgentRegistry()` lacked plain-object/array/function checks, and `createLoggingAiPlugin().onError()` called `String(error)` directly (throwing on `Symbol` or null-prototype errors).

## Decision

1. Reused `isPlainObject()`, `sanitizeFiniteNumber()`, and `sanitizeShallowRecord()` from `src/valdevra/runtimeInternals.ts`.
2. In `types.ts`, sanitized `createTextMessage()` extras/metadata without allowing `role`/`parts` overrides, and normalized all `mergeAiUsage()` fields to finite non-negative numbers.
3. In `models.ts`, normalized `estimateModelCostUsd()` inputs/rates to finite non-negative numbers, validated `createModelRegistry()` adapter/options/string IDs, and guarded `createMockModel()` options/capabilities/responses and missing `request.messages`.
4. In `agents.ts`, validated `BaseAgent`, `defineAgent()`, `defineAiPlugin()`, `createLoggingAiPlugin()`, `createSimpleTextAgent()`, and `createAgentRegistry()` contracts, guarded `sortPluginsByPriority()` against non-arrays/non-objects/`NaN` priorities, guarded `afterModel()`/`onRunEnd()` payloads, and added safe `formatErrorMessage()` in `onError()`.
5. Added a regression test in `packages/ai-core/src/ai-core.test.ts`.

## Verification & Impact

- Zero `@valdevra/core` or `@valdevra/valdevra` browser bundle gzip impact.
- Workspace unit tests advance to **`592`**, total ADRs advance to **`357`**, and verified Markdown documents advance to **`427`**.
- External/manual gates (`gitAvailable: false`, hosted Ubuntu CI, npm publish, `pnpm`, live AI providers, Dependabot activation, manual accessibility/cross-browser sweeps, and external soak tests) remain honestly open.
