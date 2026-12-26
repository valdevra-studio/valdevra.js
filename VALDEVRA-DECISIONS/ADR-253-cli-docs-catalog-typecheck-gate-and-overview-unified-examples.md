# ADR-253: CLI Docs Catalog Typecheck Gate, AI Codegen Import Fix & Unified Overview Examples

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** `ADR-249`, `ADR-250`, `ADR-251`, `ADR-252`

## Context

An audit of `VALDEVRA_DOCS_CATALOG` (`src/valdevra/cli.ts`), AI scaffold generators (`src/valdevra/codegen.ts`), and the landing-page `CODE_EXAMPLES` tabs (`src/components/OverviewView.tsx`) identified three concrete defects:

1. **Four TypeScript-invalid snippets in `VALDEVRA_DOCS_CATALOG`:**
   - `router`: called `createRouter({ routes: [homeRoute] })`, whereas `createRouter` accepts `RouteDefinition[]` directly (`createRouter([homeRoute])`).
   - `server`: passed `{ routes: [defineEndpoint({ method, path, handler })] }`, whereas `createFetchHandler` expects `endpoints:` and `defineEndpoint` requires `id` and `summary`.
   - `testing`: called `clock.advanceBy(500)`, whereas `FakeClock` exposes `clock.tick(500)`.
   - `ai`: imported `createMockModel` from `@valdevra/ai-models`, which only re-exports provider adapters/routers; `createMockModel` lives in `@valdevra/ai-core` (and unified `@valdevra/valdevra/ai`).
2. **Broken imports in all three AI scaffold generators (`src/valdevra/codegen.ts`):**
   - `generateAgentScaffold`, `generateWorkflowScaffold`, and `generateEvalScaffold` imported `createModelRegistry`, `type AiModelAdapter`, and `createMockModel` from `@valdevra/ai-models` instead of `@valdevra/ai-core`, emitting broken TypeScript/JS files when users ran `valdevra generate agent`, `valdevra generate workflow`, or `valdevra generate eval`.
   - Existing CLI tests only checked `fs.existsSync(...)` for those generated files and missed the invalid package import.
3. **Private package imports in landing-page `OverviewView.tsx` code tabs & missing automated typecheck gate for `VALDEVRA_DOCS_CATALOG`:**
   - `OverviewView.tsx` `CODE_EXAMPLES` still imported from private `@valdevra/core` and `@valdevra/server` instead of public `@valdevra/valdevra` and `@valdevra/valdevra/server`.
   - `scripts/check-docs-examples.mjs` typechecked Markdown fences and `OverviewView.tsx` `CODE_EXAMPLES`, but did not extract or typecheck `VALDEVRA_DOCS_CATALOG` examples in `src/valdevra/cli.ts`.

## Decision

1. **Fix `VALDEVRA_DOCS_CATALOG` examples in `src/valdevra/cli.ts`:**
   - `router` -> `createRouter([homeRoute])`
   - `server` -> `createFetchHandler({ endpoints: [defineEndpoint({ id: 'health', summary: 'Health check', method: 'GET', path: '/health', handler: () => ({ ok: true }) })] })`
   - `testing` -> `clock.tick(500)`
   - `ai` -> `import { createLlmAgent, createMockModel, createRunner } from '@valdevra/valdevra/ai';`
   - Preserved `packageName: '@valdevra/core/router'` (and related topic metadata) to maintain compatibility with existing CLI topic contract tests.
2. **Fix `src/valdevra/codegen.ts` AI scaffold generators & strengthen CLI tests:**
   - Updated `generateAgentScaffold`, `generateWorkflowScaffold`, and `generateEvalScaffold` to import `createModelRegistry`, `type AiModelAdapter`, and `createMockModel` from `aiCoreImport` (`@valdevra/ai-core` by default). Preserved optional `aiModelsImportPath?: string` on the spec interfaces for API compatibility.
   - Added content assertions in `packages/cli/src/cli.test.ts` verifying generated agent/workflow/eval files import from `@valdevra/ai-core` and never reference `@valdevra/ai-models` for those symbols.
3. **Align `OverviewView.tsx` `CODE_EXAMPLES` with `@valdevra/valdevra`:**
   - Updated `valdevra.config.ts`, `src/routes/orders.ts`, and `src/views/counter.view.ts` to import from `@valdevra/valdevra` and `@valdevra/valdevra/server`.
4. **Add permanent `VALDEVRA_DOCS_CATALOG` typecheck gate:**
   - Added `extractCliDocsExamples()` in `scripts/check-docs-examples.mjs` (skipping shell-only `cli` and `deploy` topics) and wired it into `checkTypedExamples()`.
   - Added a unit test for `extractCliDocsExamples()` in `scripts/check-docs.test.mjs` (`7` -> `8` docs tests).
5. **Reconcile analytics snapshot metadata (`ADR-253`, `adrCount: 244`):**
   - Updated `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-ANALYTICS.md`.
   - Kept honest repository/external gates unchanged (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, `89.3%` PRO Production Readiness).

## Consequences

- Every Markdown TS/TSX snippet, `OverviewView.tsx` code tab, and `VALDEVRA_DOCS_CATALOG` TS example is now strictly typechecked on every `npm run docs:check`.
- `valdevra generate agent`, `valdevra generate workflow`, and `valdevra generate eval` emit valid `@valdevra/ai-core` imports for `createModelRegistry`, `AiModelAdapter`, and `createMockModel`.
- Landing-page onboarding tabs match the single published `@valdevra/valdevra` package end-to-end.
