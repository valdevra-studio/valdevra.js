# ADR-358: RAG and Session Service Boundary Guards

- **Status:** Accepted & Verified (local suite)
- **Date:** 2026-12-28
- **Directive:** Master Engineering Directive V8.0

## Context

Continuing boundary hardening across modules outside the `@valdevra/core` browser bundle (`0 B` browser gzip impact), `src/valdevra/ai/memory/rag.ts` and `src/valdevra/ai/agents/session.ts` still contained unguarded option/input assumptions and raw object checks, including `createSession()` accepting non-plain `metadata` and `appendEvent()` allowing unguarded `structuredClone()` failures.

## Decision

1. **`src/valdevra/ai/memory/rag.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Guarded `cloneMetadata()`, `chunkDocument()`, `createInMemoryVectorStore()` (`options`, `embeddingProvider.embed`, `upsertChunks`, `upsertDocuments`, `deleteDocument`, `retrieve` filter/query/vector return), and `createHybridRetriever()` (`options`, `retrievers` entries, `weights`, `retrieve` results/hit entries).

2. **`src/valdevra/ai/agents/session.ts`**
   - Reused `isPlainObject()` from `../../runtimeInternals.ts`.
   - Guarded `parseStateDeltaKey()`, `createMemorySessionService()`, `applyStateDelta()`, `createSession()` (validating and cloning `metadata` before evicting an oldest session), `getSession()`, `listSessions()`, `deleteSession()`, and `appendEvent()` (wrapping `structuredClone()` errors in `ValdevraAiError('INVALID_CONFIG', ...)` and guarding `cloned.actions`).
   - Hardened `estimatePartTokens()`, `isEventVisibleInBranch()`, `eventsToMessages()`, and `compactSessionMessages()` (`options`, non-function `summarizer`, non-string summary return).

3. **Regression Tests**
   - Added `@valdevra/ai-memory ADR-358: RAG chunking, vector store, and hybrid retriever guard malformed inputs` in `packages/ai-memory/src/ai-memory.test.ts`.
   - Added `@valdevra/ai-agents ADR-358: session service and compaction guard malformed inputs and non-cloneable metadata` in `packages/ai-agents/src/ai-agents.test.ts`.

## Consequences

- Prevents invalid `createSession()` calls from evicting live sessions and ensures both RAG and session APIs fail closed with typed `ValdevraAiError('INVALID_CONFIG', ...)` errors.
- Zero impact on `@valdevra/core` or `@valdevra/valdevra` browser ESM gzip budgets and zero new runtime dependencies.
- Local workspace tests: **`585`**; ADR count: **`349`**; Markdown docs: **`419`**.
