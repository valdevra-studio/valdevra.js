# ADR-091: AI OpenAPI, SSE, Resilience, RAG & Guardrail Hardening

- **Date**: 2026-12-21
- **Status**: Accepted
- **Scope**: `src/valdevra/ai/protocols/openapi.ts`, `src/valdevra/ai/models/sse.ts`, `src/valdevra/ai/models/resilience.ts`, `src/valdevra/ai/memory/rag.ts`, `src/valdevra/ai/evals/guardrails.ts`

## Context
Following `ADR-090`, the remaining AI protocol, model streaming, resilience, RAG retrieval, and guardrail modules were audited for prototype-safety, traversal, boundedness, and stateful-regex defects:
1. **`src/valdevra/ai/protocols/openapi.ts`**: `derefSchema()` copied schema keys and `properties` entries without skipping `__proto__`/`constructor`/`prototype` or using `Object.defineProperty`; `validateAgainstJsonSchemaNode()` checked `obj[reqKey] === undefined` without `hasOwnProperty` (allowing inherited keys like `toString` to pass as required fields); parameter property/header maps lacked unsafe-key guards; and path parameter interpolation permitted raw dot segments (`.` / `..`).
2. **`src/valdevra/ai/models/sse.ts`**: `sanitizeModelJson()` lacked cycle detection (causing cyclic graphs to recurse until the depth cap), and `parseNdjsonStream()` let raw `SyntaxError` escape on malformed NDJSON frames.
3. **`src/valdevra/ai/models/resilience.ts`**: `readHttpErrorDetail()` called unbounded `res.text()` before slicing to 500 chars, and `sleep()` passed raw `ms` directly to `setTimeout()` without clamping to the 32-bit signed max (`2_147_483_647`).
4. **`src/valdevra/ai/memory/rag.ts`**: `chunkDocument()` and `upsertChunks()` let `DataCloneError` escape on non-cloneable metadata, and `retrieve()` matched `opts.filter` keys without `hasOwnProperty` (allowing `Object.prototype` matches such as `toString`).
5. **`src/valdevra/ai/evals/guardrails.ts`**: `createPromptInjectionGuardrail()` ran `.test()` directly on caller-supplied RegExps; patterns with `/g` or `/y` flags retained `lastIndex`, causing alternating false negatives on repeated evaluations.

## Decision
1. **OpenAPI (`openapi.ts`)**: Strip `UNSAFE_POINTER_KEYS` and assign via `Object.defineProperty` across `derefSchema()`, parameter `properties`, and `paramHeaders`; enforce `Object.prototype.hasOwnProperty.call` for required/property validation and arg lookup; reject `.`/`..` dot-segment path parameters; and use a function replacer in `renderedPath.replace()`.
2. **SSE / NDJSON (`sse.ts`)**: Add DAG-safe `WeakSet` cycle detection (unwound in `finally`) to `sanitizeModelJson()` and wrap NDJSON `JSON.parse()` failures in `ValdevraAiError('MODEL_ERROR', ...)`.
3. **Model Resilience (`resilience.ts`)**: Stream-bound `readHttpErrorDetail()` to `65_536` bytes (`MAX_ERROR_BODY_READ_BYTES`) with best-effort cancellation and clamp `sleep()` delays to `[1, 2_147_483_647]`.
4. **RAG (`rag.ts`)**: Wrap `structuredClone` in `cloneMetadata()` throwing `ValdevraAiError('INVALID_CONFIG', ...)` and enforce `hasOwnProperty` on `retrieve()` filter matching.
5. **Guardrails (`guardrails.ts`)**: Strip `g`/`y` flags from custom prompt-injection patterns on initialization so `.test()` is stateless and deterministic.

## Consequences
- Closes prototype, dot-segment path traversal, unbounded error-body read, 32-bit retry timer overflow, and stateful-regex guardrail bypass bugs across Valdevra's AI packages.
- Maintains `0` external runtime dependencies across all 11 `@valdevra/*` packages.
- Covered by regression tests in `packages/ai-protocols/src/ai-protocols.test.ts`, `packages/ai-models/src/ai-models.test.ts`, `packages/ai-memory/src/ai-memory.test.ts`, and `packages/ai-evals/src/ai-evals.test.ts`.
