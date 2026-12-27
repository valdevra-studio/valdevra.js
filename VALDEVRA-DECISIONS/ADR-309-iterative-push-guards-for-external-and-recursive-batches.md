# ADR-309: Iterative Push Guards for External, Paginated & Recursive Batches

- **Status:** Accepted (`VERIFIED` locally under Master Engineering Directive V8.0)
- **Date:** 2026-12-27
- **Release Scope:** `1.1.2` (source workspace; `gitAvailable: false`)

## Context

Following `ADR-308`, a targeted scan of `.push(...)` array-spread call sites across `src/valdevra/` identified eight remaining sites (zero `@valdevra/core` browser bundle impact) where spreading external/paginated/multi-turn/recursive arrays into `Array.prototype.push(...)` could throw `RangeError: Maximum call stack size exceeded` on very large batches:

1. **`src/valdevra/cloudArtifacts.ts:997`:** `collected.push(...json.items)` when paging GCS object listings.
2. **`src/valdevra/storage.ts:1808` & `1947`:** `out.push(...res.objects)` in `scanAllMetas()` and `scanAllObjects()`.
3. **`src/valdevra/adapters.ts:565`:** `found.push(...batch)` inside Redis `SCAN` iteration.
4. **`src/valdevra/graphql.ts:1293` & `1297`:** `out.push(...collectFields(...))` during named and inline fragment expansion.
5. **`src/valdevra/ai/evals/eval.ts:525`:** `allEvents.push(...res.events)` across multi-turn evaluation traces.
6. **`src/valdevra/ai/agents/llmAgent.ts:370`:** `messages.push(...compacted.messages)` when appending compacted session history.

## Decision

1. Replace all eight `.push(...arr)` call sites listed above with explicit `for...of` push loops.
2. Add two regression tests verifying both static invariants and `150,000`-item runtime handling without `RangeError`:
   - `packages/server/src/server.test.ts`: `ADR-309: server pagination and GraphQL field collection avoid push-spread stack overflow`.
   - `packages/ai-evals/src/ai-evals.test.ts`: `@valdevra/ai-evals ADR-309: eval and llmAgent append events and compacted messages iteratively without spread overflow`.
   (Brings `workspaceTestsCount` to `508`, `adrCount` to `300`, and Markdown docs to `370`.)
3. Synchronize analytics snapshot metadata (`snap-0002-adr-308` -> `snap-0002-adr-309`) and authoritative status/maturity documentation.

## Verification Scope & Honest Boundaries

- Verified locally on Node.js `v22.24.0` (`npm run test`, `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, `npm run pack:check`, `npm run build && npm run test:production-server`, strict CLI lint/a11y/SEO/security audits, and `compile_applet` + `lint_applet`).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`; `pnpm` unavailable in container).
