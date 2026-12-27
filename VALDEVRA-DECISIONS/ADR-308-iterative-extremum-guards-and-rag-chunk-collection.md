# ADR-308: Iterative Extremum Calculations & RAG Chunk Collection

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

An audit of array-spread patterns across `src/valdevra/` surfaced six call sites where spreading potentially large arrays into `Math.max(...)`, `Math.min(...)`, or `Array.prototype.push(...)` could throw `RangeError: Maximum call stack size exceeded` once lengths exceed engine argument-stack limits (or allocate unnecessary intermediate arrays):

1. **`src/valdevra/ai/memory/memoryService.ts:328`:** `Math.max(0, ...bm25Scores)` when normalizing lexical scores across large memory pools.
2. **`src/valdevra/ai/memory/rag.ts:253`:** `Math.max(0, ...bm25Scores)` when normalizing lexical scores across large vector-store chunk pools.
3. **`src/valdevra/ai/memory/rag.ts:212`:** `allChunks.push(...chunkDocument(doc, chunkOptions))` when ingesting documents that split into very large chunk counts.
4. **`src/valdevra/viewProComponents.ts:3409–3410`:** `Math.min(...clean)` and `Math.max(...clean)` inside `computeSparklineGeometry()`.
5. **`src/valdevra/cli.ts:2569` & `2613`:** `Math.min(...fileResults.map((fr) => fr.score))` in both `audit a11y` and `audit seo` multi-file aggregations.

## Decision

1. Replace `Math.max(0, ...bm25Scores)` in `src/valdevra/ai/memory/memoryService.ts` and `src/valdevra/ai/memory/rag.ts` with iterative `for` loops.
2. Replace `allChunks.push(...chunkDocument(doc, chunkOptions))` in `src/valdevra/ai/memory/rag.ts` with a `for...of` push loop.
3. Replace `Math.min(...clean)` and `Math.max(...clean)` in `src/valdevra/viewProComponents.ts` `computeSparklineGeometry()` with a single-pass iterative `for` loop.
4. Replace `Math.min(...fileResults.map((fr) => fr.score))` in `src/valdevra/cli.ts` (`audit a11y` and `audit seo`) with iterative `for` loops (eliminating both spread overflow and intermediate `.map()` array allocation).
5. Add three targeted regression tests:
   - `packages/core/src/core.test.ts`: `ADR-308: computeSparklineGeometry handles 150,000 points without RangeError`.
   - `packages/ai-memory/src/ai-memory.test.ts`: `@valdevra/ai-memory ADR-308: memoryService and rag compute maxBm25 and collect chunks iteratively without spread overflow`.
   - `packages/cli/src/cli.test.ts`: `ADR-308: cli.ts computes a11y and seo minimum scores iteratively without Math.min spread`.
   (Brings `workspaceTestsCount` to `506`, `adrCount` to `299`, and Markdown docs to `369`.)
6. Synchronize analytics snapshot metadata (`snap-0002-adr-308`) and authoritative status/maturity documentation.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, `npm run pack:check`, `npm run build && npm run test:production-server`, strict CLI lint/a11y/SEO/security audits, and `compile_applet` + `lint_applet`).
- Confirmed zero remaining `Math.max`/`Math.min` array-spread call sites in `src/valdevra` (`--exclude='*.test.*'`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
