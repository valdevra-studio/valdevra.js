# ADR-272: Unified `@valdevra/valdevra` Copy & Demo Parity Across `src/components/`

- **Date:** 2026-12-26
- **Status:** Accepted & Verified (Local Workspace)
- **Domain Scope:** `DOM-02` (Monorepo & Package Infrastructure), `DOM-32` (TypeScript & Developer Experience), `DOM-36` (Documentation & Developer Ecosystem)

## Context

Following `ADR-251`, `ADR-256`, and `ADR-268` (making `@valdevra/valdevra` the sole public npm package while keeping all 11 internal `@valdevra/*` workspaces private), 13 remaining references to private `@valdevra/core`, `@valdevra/core/ui`, and `@valdevra/server` persisted in `src/components/ProWorkbenches.tsx` (12 labels, badges, and demo snippets) and `src/components/StudioView.tsx` (1 comment).

## Decision

1. **`src/components/StudioView.tsx`:** Updated the live interactive preview demo comment from `@valdevra/core` to `@valdevra/valdevra`.
2. **`src/components/ProWorkbenches.tsx`:** Migrated all 12 remaining user-facing labels, tree view items, badges, status copy, and demo code snippets from `@valdevra/core`, `@valdevra/core/ui`, and `@valdevra/server` to the exported `@valdevra/valdevra`, `@valdevra/valdevra/ui`, and `@valdevra/valdevra/server` subpaths.
3. **Invariant regression test (`packages/react/src/react.test.tsx`):** Added an `ADR-272` test asserting no non-test `.ts`/`.tsx` file under `src/components/` references private `@valdevra/(core|server|cli)` package names (`442` total workspace tests).
4. **Analytics & authoritative V2 doc sync:** Bumped snapshot metadata/assertions and production smoke check to `snap-0002-adr-272` (`263` ADRs, `333` Markdown docs), and updated all authoritative V2 docs.

## Consequences

- Every public UI workbench, demo snippet, and Studio comment consistently teaches the public `@valdevra/valdevra` package and its verified subpaths (`./ui`, `./view`, `./server`).
- Automated test coverage in `packages/react/src/react.test.tsx` prevents regressions back to private workspace names in `src/components/`.
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
