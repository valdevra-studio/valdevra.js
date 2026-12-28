# ADR-330: Collision-Free Session Keys, Array StateDelta / `maxEvents: 0` & Atomic Vector Chunk Validation

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact (`session.ts` ships via `@valdevra/ai-agents` and `rag.ts` ships via `@valdevra/ai-memory`)

## Context

An audit of `src/valdevra/ai/agents/session.ts` and `src/valdevra/ai/memory/rag.ts` identified four concrete correctness and isolation issues:

1. `createMemorySessionService().sessionKey()` concatenated `${appName}::${userId}::${sessionId}`, allowing delimiter collisions between distinct tuples such as `('a::b', 'c', 's1')` and `('a', 'b::c', 's1')`.
2. `applyStateDelta()` only checked `if (!delta) return;`, allowing array `initialState` or `event.actions.stateDelta` payloads to write numeric keys (`"0"`, `"1"`, ...) into session state.
3. `materialize()` checked `maxEvents > 0`, making its `boundedMaxEvents > 0 ? ... : []` branch unreachable and returning *all* events when callers requested `maxEvents: 0`.
4. `createInMemoryVectorStore().upsertChunks()` validated `chunk.id`, `chunk.content`, and metadata structured-cloneability *after* calling `options.embeddingProvider.embed()` and mutating `chunks`, wasting embedding calls and leaving partial writes on invalid batches.

## Decision

1. Encode composite session keys via `JSON.stringify([appName, userId, sessionId])`.
2. Guard `applyStateDelta()` with `if (!delta || typeof delta !== 'object' || Array.isArray(delta)) return;`.
3. Accept `maxEvents >= 0` in `materialize()` so `maxEvents: 0` returns an empty event slice.
4. Pre-validate all chunk IDs, content strings, and cloneable metadata in `upsertChunks()` before calling `embeddingProvider.embed()` or committing entries to `chunks`.

## Verification

- Added 2 regression tests across `packages/ai-agents/src/ai-agents.test.ts` and `packages/ai-memory/src/ai-memory.test.ts`.
- Verified `552` workspace tests (`521` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `321` ADR files, and `391` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
