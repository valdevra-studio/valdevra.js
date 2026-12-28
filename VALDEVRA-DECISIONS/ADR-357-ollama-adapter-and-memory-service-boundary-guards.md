# ADR-357: Ollama Adapter and Memory Service Boundary Guards

- **Status:** Accepted & Verified (local suite)
- **Date:** 2026-12-28
- **Directive:** Master Engineering Directive V8.0

## Context

Continuing boundary hardening across modules outside the `@valdevra/core` browser bundle (`0 B` browser gzip impact), `src/valdevra/ai/models/ollama.ts` and `src/valdevra/ai/memory/memoryService.ts` had unguarded object/array assumptions, and `createMemoryService().asAccessor(scope).search()` allowed callers to override a pinned `scope.userId` or `scope.namespace`.

## Decision

1. **`src/valdevra/ai/models/ollama.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Hardened `mapOllamaMessages()`, `buildPayload()`, and `mapUsage()` (string `systemInstruction`, array `messages`/`tools`, plain-object entries, array-or-string `stopSequences`, plain-object `config`/`responseFormat`).
   - Validated `createOllamaModel()` options (`model`, `fetch`, `id`, `capabilities`) and hardened `generate()` / `generateStream()` against non-plain `request`, `message`, `tool_calls`, `function`, `arguments`, and `chunk` values.

2. **`src/valdevra/ai/memory/memoryService.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Hardened `tokenizeText()`, `buildTermFrequency()`, `cosineSimilarity()` (finite numeric elements), and `scoreBm25()`.
   - Validated `createMemoryService()` options and `embeddingProvider.embed`, plus `addEntry()`, `addSession()`, `search()`, `deleteEntry()`, `clearNamespace()`, and `listEntries()` inputs (blocking non-array `tags`/`includeAuthors` string-iteration confusion and non-plain `metadata`).
   - **Tenant-isolation fix**: `asAccessor(scope).search()` now pins `scope.userId` and `scope.namespace` so caller `opts` cannot override a scoped accessor's tenant boundary.

3. **Regression Tests**
   - Added `@valdevra/ai-models ADR-357: Ollama adapter rejects malformed options/requests and skips bad entries` in `packages/ai-models/src/ai-models.test.ts`.
   - Added `@valdevra/ai-memory ADR-357: memoryService guards malformed inputs and pins scoped accessor userId/namespace` in `packages/ai-memory/src/ai-memory.test.ts`.

## Consequences

- Closes cross-user/cross-namespace override risk in scoped `AiMemoryAccessor` instances and fails closed on malformed Ollama/memory configurations.
- Zero impact on `@valdevra/core` or `@valdevra/valdevra` browser ESM gzip budgets and zero new runtime dependencies.
- Local workspace tests: **`583`**; ADR count: **`348`**; Markdown docs: **`418`**.
