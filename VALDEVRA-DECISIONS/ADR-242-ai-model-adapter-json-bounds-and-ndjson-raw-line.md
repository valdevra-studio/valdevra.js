# ADR-242: AI Model Adapter Bounded JSON Parsing and Raw NDJSON Line Enforcement

**Date:** 2026-12-24  
**Status:** Accepted

## Context

Reviewing `@valdevra/ai-models` response parsing surfaced two gaps:

1. `src/valdevra/ai/models/{anthropic,openai,gemini}.ts` called `await res.json()` directly inside `generate()` with no byte limit, no structured `ValdevraAiError('MODEL_ERROR', ...)` handling for malformed/non-object JSON, and no `sanitizeModelJson()` call (unlike `ollama.ts`, which still lacked a streaming byte cap).
2. `parseNdjsonStream()` in `src/valdevra/ai/models/sse.ts` trimmed newline-terminated lines before checking `assertStreamBufferWithinLimit()`, allowing whitespace-padded lines to exceed `maxBufferBytes`.

## Decision

- Added shared `readSafeModelJson<T>(res, providerName, maxBytes = 16 MiB)` in `src/valdevra/ai/models/resilience.ts` (fast-rejecting oversized `Content-Length`, cancelling oversized `ReadableStream` responses, wrapping `JSON.parse()` failures as `ValdevraAiError('MODEL_ERROR', ...)`, requiring a non-null plain object, and running `sanitizeModelJson()`).
- Reused `readSafeModelJson()` across all four model adapters: `anthropic.ts`, `openai.ts`, `gemini.ts`, and `ollama.ts` (removing the now-unused `sanitizeModelJson` import from `ollama.ts`).
- Checked `assertStreamBufferWithinLimit(rawLine, ...)` before `.trim()` inside `parseNdjsonStream()`.

## Consequences

- Uniform byte-bounded, prototype-safe, structured JSON error handling across all four built-in model adapters with zero new module edges or runtime dependencies.
- Closes the whitespace-padded line bypass in `parseNdjsonStream()`.
