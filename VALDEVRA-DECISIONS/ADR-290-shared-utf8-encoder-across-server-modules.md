# ADR-290: Shared `runtimeInternals.ts:utf8` Encoder Across Server & Security Modules

- **Status:** Accepted
- **Date:** 2026-12-27
- **Scope:** `src/valdevra/{auth,realtime,graphql,staticRender,streaming,middleware,analyzer,rsc}.ts`, `packages/server/src/server.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/{snapshots,analytics.test}.ts`, status & analytics docs

## Context

Following `ADR-289`, an encoder allocation audit identified 13 redundant `new TextEncoder()` instantiations across eight server, streaming, and security modules (`auth.ts`, `realtime.ts`, `graphql.ts`, `staticRender.ts`, `streaming.ts`, `middleware.ts`, `analyzer.ts`, and `rsc.ts`), even though `src/valdevra/runtimeInternals.ts` already exports a shared singleton `utf8 = new TextEncoder()`.

## Decision

1. Replace all 13 `new TextEncoder()` allocations across `auth.ts` (4), `realtime.ts` (2), `graphql.ts` (1), `staticRender.ts` (1), `streaming.ts` (2), `middleware.ts` (1), `analyzer.ts` (1), and `rsc.ts` (1) with `utf8` imported from `src/valdevra/runtimeInternals.ts`.
2. Add 1 regression test in `packages/server/src/server.test.ts` enforcing the zero-local-`new TextEncoder()` invariant across all 8 files and smoke-checking `createSseStream().send()` / `.comment()`.

## Consequences

- Workspace tests advance from `476` to **`477`** (`449` core/server/packages + `23` react + `5` unified `@valdevra/valdevra`).
- Total ADR count advances from `280` to **`281`** (`snap-0002-adr-290`, `351` verified Markdown files).
- External/manual gates remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness; `gitAvailable: false`).
