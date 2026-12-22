# ADR-139: AI Model SSE Sanitization & Token Clamping, Router Prototype/Multipart/Redirect Parity, and Compiler Shared-Chunk Bounds

- **Status**: Accepted
- **Date**: 2026-12-22
- **Phase**: 137

## Context
Targeted audits of `src/valdevra/ai/models/{openai,anthropic,gemini}.ts`, `src/valdevra/router.ts`, and `src/valdevra/compiler.ts` uncovered concrete correctness, resilience, and safety defects:
1. **AI model adapter SSE parsing and usage token coercion (`ai/models/openai.ts`, `anthropic.ts`, `gemini.ts`)**: `generateStream()` called `JSON.parse(frame.data)` directly without `try/catch` or `sanitizeModelJson()`, allowing malformed SSE frames to throw untyped `SyntaxError`s and bypassing prototype-key sanitization; `mapUsage()` accepted non-finite or negative provider token counts (e.g., strings, `null`, negative numbers) directly.
2. **Router prototype lookups, multipart parsing failures, and query-only redirects (`router.ts`)**: `buildHref()` read `params[key]` without own-property checks, allowing keys such as `:toString`, `*constructor`, or `:valueOf?` to resolve from `Object.prototype`; `parseActionRequestPayload()` called `await request.formData()` without `try/catch`, turning malformed `multipart/form-data` payloads into HTTP `500`; and `createRouteRequestHandler()` compared only `state.path !== requestedPathOnly` when deciding whether to emit a redirect, silently dropping query-only redirects such as `/search` -> `/search?tab=all`.
3. **Compiler shared-chunk threshold `NaN` propagation (`compiler.ts`)**: `compileValdevraProject()` passed `options.sharedChunkMinRefs` directly into `Math.max(2, Math.floor(...))`, allowing `NaN` to disable shared chunk extraction silently.

## Decision
1. Added `toFiniteTokenCount(val: unknown): number` across OpenAI-compatible, Anthropic, and Gemini model adapters to clamp non-finite or negative token counts to `0`, and wrapped `generateStream()` SSE `JSON.parse(frame.data)` in `try/catch` passing parsed objects through `sanitizeModelJson()` and throwing `ValdevraAiError('MODEL_ERROR', ...)` on malformed JSON frames.
2. Guarded wildcard, optional, and required parameter lookups in `buildHref()` with `Object.prototype.hasOwnProperty.call(params, key)`; wrapped `request.formData()` in `parseActionRequestPayload()` to return `{ ok: false, status: 400, error: 'Invalid multipart/form-data request payload' }`; and updated `createRouteRequestHandler()` redirect detection to compare normalized pathname plus sorted query string so query-only redirects fire while semantically identical parameter orderings remain no-ops.
3. Guarded `options.sharedChunkMinRefs` in `compileValdevraProject()` with `typeof === 'number' && Number.isFinite(...)` before clamping to `Math.max(2, Math.floor(...))`, falling back to `2`.

## Consequences
- Streaming AI model adapters consistently surface typed `MODEL_ERROR` exceptions on malformed SSE frames, sanitize parsed frame objects, and report bounded non-negative token counts.
- `buildHref()` cannot leak `Object.prototype` properties into generated URLs, malformed multipart action uploads fail closed with HTTP `400`, and query-only redirects emit proper `30x` responses without redundant reordered-query loops.
- `compileValdevraProject()` preserves shared chunk splitting deterministically even when callers supply non-finite `sharedChunkMinRefs` values.
