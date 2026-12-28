# ADR-355: Model Router and OpenAI Adapter Boundary Guards

- **Status:** Accepted & Verified (local suite)
- **Date:** 2026-12-28
- **Directive:** Master Engineering Directive V8.0

## Context

Continuing boundary hardening across modules outside the `@valdevra/core` browser bundle (`0 B` browser gzip impact), `src/valdevra/ai/models/router.ts` and `src/valdevra/ai/models/openai.ts` still assumed well-formed plain objects, arrays, and function callbacks for options, rules, model adapters, capabilities, messages, tools, usage metadata, and provider JSON/SSE frames.

## Decision

1. **`src/valdevra/ai/models/router.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Added `getCaps()` helper so missing/non-object `adapter.capabilities` never throws during `supportsRequest()` or `mergeCapabilities()`.
   - Validated `createModelRouter()` options, non-empty `models` array, and each adapter's `id` and `generate()` function; guarded non-array `rules`, malformed rule entries, non-string `modelIds`, non-function `onFallback`, and non-plain `request` in `generate()` / `generateStream()`.
   - Guarded `Array.isArray(request.tools)`, `Array.isArray(request.messages)`, `isPlainObject(request.config)`, and `isPlainObject(request.config.responseFormat)` in `supportsRequest()`, plus `typeof candidate.generateStream === 'function'`.

2. **`src/valdevra/ai/models/openai.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Hardened `mapOpenAiMessages()` (string `systemInstruction`, array `messages`, plain-object messages/parts, string `text`/`dataBase64`/`fileUri`/`name`).
   - Hardened `buildPayload()` (array `tools` with plain-object entries, plain-object `toolChoice` with string `name`, plain-object `config`/`responseFormat`, array-or-string `stopSequences`).
   - Hardened `safeParseJsonArgs()` (`typeof raw === 'string'`) and `mapUsage()` (plain-object `raw`, `prompt_tokens_details`, `completion_tokens_details`).
   - Validated `createOpenAiCompatibleModel()` options (`model`, `fetch`, `provider`, `id`, `organization`, `pricing`, `capabilities`) and hardened `generate()` / `generateStream()` against non-plain `request`, `choice`, `message`, `delta`, `tool_calls`, `function`, `usage`, and non-string `json.model`/`choice.finish_reason`/`frame.data`.

3. **Regression Test**
   - Added `@valdevra/ai-models ADR-355: model router and OpenAI adapter reject malformed options/requests and skip bad entries` in `packages/ai-models/src/ai-models.test.ts`.

## Consequences

- `@valdevra/ai-models` fails closed with clear `ValdevraAiError('INVALID_CONFIG', ...)` on invalid router/adapter configuration and safely skips malformed runtime entries without crashing.
- Zero impact on `@valdevra/core` or `@valdevra/valdevra` browser ESM gzip budgets and zero new runtime dependencies.
- Local workspace tests: **`580`**; ADR count: **`346`**; Markdown docs: **`416`**.
