# ADR-367: AI Memory Artifacts Bridge and Tools Boundary Guards

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `src/valdevra/ai/memory/artifactsBridge.ts`, `src/valdevra/ai/memory/tools.ts`, `packages/ai-memory/src/ai-memory.test.ts`

## Context

Under **Master Engineering Directive V8.0**, `src/valdevra/ai/memory/artifactsBridge.ts` and `src/valdevra/ai/memory/tools.ts` were the final two remaining unhardened modules inside `src/valdevra/ai/`. External callers, custom `ArtifactStore`/`AiMemoryService`/`AiRetriever` adapters, or malformed tool definitions could pass non-plain options, missing method contracts, non-finite/out-of-range `defaultLimit`/`defaultTopK`/`defaultTtlSeconds`, invalid artifact versions, non-binary `load()` payloads, or non-array/null list entries.

## Decision

Harden both modules while reusing `isPlainObject()`, `sanitizeFiniteInt()`, and `utf8Dec` from `src/valdevra/runtimeInternals.ts` and `ValdevraAiError` from `src/valdevra/ai/types.ts` (zero `@valdevra/core` browser bundle impact):

1. **`src/valdevra/ai/memory/artifactsBridge.ts`:**
   - Validate plain-object options, `store` contract (`save`, `load`, `listVersions` functions), non-empty `ownerId`, optional string `sessionId`, and finite non-negative `defaultTtlSeconds` in `createArtifactAccessor()`.
   - Validate plain-object `save()` input, non-empty `key`, `string | Uint8Array` `data`, optional string `contentType`, optional plain-object `metadata`, and the returned `{ key, version }` record shape.
   - Validate non-empty `key`, optional positive safe-integer `version`, and the returned `{ data: Uint8Array, contentType: string, version: finite number }` shape in `load()`.
   - Guard `listVersions()` against non-array store responses and malformed/non-positive/non-integer entries while preserving strict `ownerId` isolation.
   - Validate plain-object options and non-empty optional `ownerId` in `createMemoryArtifactAccessor()`, preserving typed `ArtifactStoreOptions` narrowing for strict TypeScript compilation.

2. **`src/valdevra/ai/memory/tools.ts`:**
   - Validate plain-object options, non-empty optional `name`/`description`/`appName`/`defaultNamespace`/`id` strings, and service/accessor/retriever method contracts across `createLoadMemoryTool()`, `createSaveMemoryTool()`, `createArtifactTools()`, `createArtifactToolset()`, and `createRetrievalTool()`.
   - Clamp `defaultLimit` to `[1, 25]` and `defaultTopK` to `[1, 20]` using `sanitizeFiniteInt()`.
   - Filter non-object entries from `mem.search()` and `retriever.retrieve()` results, reject malformed `memoryService.addEntry()` return records, reject non-`Uint8Array` `loadArtifact` payloads, filter non-positive/non-integer `listArtifactVersions` entries, and guard `h.metadata`/non-finite `h.score` when building retrieval `citations`.

3. **Regression Testing:**
   - Added one comprehensive `ADR-367` regression test in `packages/ai-memory/src/ai-memory.test.ts` covering all option, contract, numeric bound, and return-shape guards (`15/15` `@valdevra/ai-memory` tests passing; `53/53` compatibility checks including strict `tsc -p tsconfig.packages.json` and `@valdevra/core` gzip budget).

## Consequences

- All files under `src/valdevra/ai/` now enforce consistent runtime boundary validation with zero additional dependencies and zero browser bundle overhead.
- Analytics snapshot progression advances to `snap-0002-adr-367` (`358` ADRs, `593` workspace tests, `428` Markdown docs), with external/manual gates honestly kept open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
