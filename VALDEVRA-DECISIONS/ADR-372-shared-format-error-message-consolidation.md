# ADR-372: Shared `formatErrorMessage` Consolidation Across Server, CLI, and AI

- **Status:** Accepted
- **Date:** 2026-12-28
- **Scope:** `src/valdevra/runtimeInternals.ts`, `src/valdevra/ai/types.ts`, `server.ts`, `src/valdevra/{cli,workflow,repository,jobs,storage,audit,auth,ssr,staticRender}.ts`, `packages/server/src/server.test.ts`

## Context

After `ADR-371` eliminated raw `String(err)` conversions across `src/valdevra/ai/`, 49 similar inline `err instanceof Error ? err.message : String(err)` sites remained across server/CLI/runtime modules outside `@valdevra/core`, alongside two identical implementations of `formatErrorMessage()` in `server.ts` and `src/valdevra/ai/types.ts`.

## Decision

1. Export a single shared `formatErrorMessage(error: unknown): string` helper from `src/valdevra/runtimeInternals.ts` (tree-shaken to zero bytes inside `@valdevra/core`, keeping the core browser bundle gzip budget unchanged).
2. Re-export `formatErrorMessage as formatAiErrorMessage` from `src/valdevra/ai/types.ts` and remove the duplicate local `formatErrorMessage()` definition from `server.ts`.
3. Replace all 49 inline `instanceof Error ? ... : String(...)` conversions across `cli.ts` (22), `workflow.ts` (12), `repository.ts` (7), `jobs.ts` (2), `storage.ts` (2), `audit.ts` (1), `auth.ts` (1), `ssr.ts` (1), and `staticRender.ts` (1) with `formatErrorMessage()`.
4. Add a behavioral regression test (`ADR-372`) in `packages/server/src/server.test.ts` asserting that a `runSequential` step throwing `Object.create(null)` fails cleanly with `error: 'Unknown error'` and emits a `workflow:error` event with `detail: 'Unknown error'`.

## Consequences

- Single authoritative error-stringification helper shared across server, CLI, and AI modules with zero duplicate definitions.
- Total ADR count advances from `362` to `363`, Markdown documentation count from `432` to `433`, and workspace tests from `594` to `595`.
- All external/manual PRO maturity gates (`8` open items: `5 P1`, `3 P2`) remain honestly open (`PRO-4`, `89.3%` PRO Production Readiness; `100.0%` baseline functional completeness).
