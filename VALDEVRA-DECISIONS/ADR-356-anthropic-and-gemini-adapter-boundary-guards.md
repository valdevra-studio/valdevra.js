# ADR-356: Anthropic and Gemini Adapter Boundary Guards

- **Status:** Accepted & Verified (local suite)
- **Date:** 2026-12-28
- **Directive:** Master Engineering Directive V8.0

## Context

Continuing boundary hardening across modules outside the `@valdevra/core` browser bundle (`0 B` browser gzip impact), `src/valdevra/ai/models/anthropic.ts` and `src/valdevra/ai/models/gemini.ts` still assumed plain objects, arrays, and valid strings/numbers for options, requests, messages, tools, usage metadata, and provider JSON/SSE frames.

## Decision

1. **`src/valdevra/ai/models/anthropic.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Hardened `mapMessagesToAnthropic()`, `mapUsage()`, and `buildPayload()` (string `systemInstruction`, array `messages`/`tools`, plain-object entries, finite `maxOutputTokens`/`defaultMaxTokens`, array-or-string `stopSequences`, plain-object `toolChoice` with string `name`).
   - Validated `createAnthropicModel()` options (`model`, `fetch`, `id`, `anthropicVersion`, `defaultMaxTokens`, `pricing`, `capabilities`) and hardened `generate()` / `generateStream()` against non-plain `request`, `block`, `usage`, `ev`, `ev.message`, `ev.content_block`, `ev.delta`, and non-string `json.model`/`json.stop_reason`/`frame.data`.

2. **`src/valdevra/ai/models/gemini.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Hardened `mapMessagesToGemini()`, `buildPayload()`, `mapUsage()`, and `extractParts()` (string `systemInstruction`, array `messages`/`tools`, plain-object entries, plain-object `part.output`/`config`/`responseFormat`/`toolChoice`/`functionCall`/`args`, array-or-string `stopSequences`).
   - Validated `createGeminiModel()` options (`model`, `fetch`, `id`, `pricing`, `capabilities`) and hardened `generate()` / `generateStream()` against non-plain `request`, `candidate`, `content`, `usageMetadata`, and non-string `frame.data`.

3. **Regression Test**
   - Added `@valdevra/ai-models ADR-356: Anthropic and Gemini adapters reject malformed options/requests and skip bad entries` in `packages/ai-models/src/ai-models.test.ts`.

## Consequences

- `@valdevra/ai-models` fails closed with `ValdevraAiError('INVALID_CONFIG', ...)` on invalid Anthropic/Gemini options or requests and safely skips malformed runtime entries without crashing.
- Zero impact on `@valdevra/core` or `@valdevra/valdevra` browser ESM gzip budgets and zero new runtime dependencies.
- Local workspace tests: **`581`**; ADR count: **`347`**; Markdown docs: **`417`**.
