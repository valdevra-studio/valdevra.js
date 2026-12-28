# ADR-331: Atomic Memory Eviction, Pre-Embed Metadata Validation & `maxTurns: 0`

- **Status:** Accepted & Verified
- **Date:** 2026-12-27
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact (`memoryService.ts` ships via `@valdevra/ai-memory`)

## Context

An audit of `src/valdevra/ai/memory/memoryService.ts` identified three concrete correctness and data-integrity defects:

1. `createMemoryService().addEntry()` called `pruneExpired()` and evicted the oldest entry *before* validating `ttlSeconds`, `expiresAt`, `structuredClone(input.metadata)`, and `options.embeddingProvider.embed()`, causing failed writes to permanently evict valid entries and wasted embedding calls on uncloneable metadata.
2. When `entries.size >= maxEntries`, `addEntry()` evicted the oldest entry even when updating an *existing* entry ID (`entries.has(id)`), shrinking the store unnecessarily by one unrelated record.
3. `addSession()` checked `opts.maxTurns > 0` before constructing `maxTurns`, making its `maxTurns > 0 ? candidates.slice(-maxTurns) : []` branch unreachable for `maxTurns: 0` and ingesting all candidate turns instead of zero.

## Decision

1. Validate `ttlSeconds`, `expiresAt`, and `structuredClone(input.metadata)` (wrapping non-cloneable failures in `ValdevraAiError('INVALID_CONFIG', ...)`) *before* calling `options.embeddingProvider.embed()`.
2. Run `pruneExpired()`, look up `existing = entries.get(id)`, and evict the oldest entry only when `!existing && entries.size >= maxEntries` immediately before committing to `entries`.
3. Accept `opts.maxTurns >= 0` in `addSession()` so `maxTurns: 0` yields an empty slice and ingests zero turns.

## Verification

- Added 1 regression test in `packages/ai-memory/src/ai-memory.test.ts` covering pre-embed validation without eviction, failed-embed eviction safety, update-at-capacity preservation, and `addSession(..., { maxTurns: 0 })`.
- Verified `553` workspace tests (`522` core/server/packages + `26` react + `5` unified `@valdevra/valdevra`), `322` ADR files, and `392` Markdown docs.
- External/manual release gates remain honestly open (`gitAvailable: false`, `pnpm` not installed locally, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
