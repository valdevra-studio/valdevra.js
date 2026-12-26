# ADR-254: AI Codegen Contract Fixes, CLI README Parity & 57-File Scaffold Typecheck Gate

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** `ADR-251`, `ADR-252`, `ADR-253`

## Context

Following `ADR-253`, a strict `tsc` audit across all `18` scaffold generators in `src/valdevra/codegen.ts` plus the starter project (`57` generated files total) uncovered three real runtime/compile-time defects in the generated AI templates, plus stale private CLI commands in `packages/cli/README.md`:

1. **`generateAiToolScaffold` (`src/valdevra/codegen.ts:974`):** Generated tests imported and called a nonexistent `createToolContext(...)` helper from `@valdevra/ai-core`.
2. **`generateWorkflowScaffold({ mode: 'graph' })` (`src/valdevra/codegen.ts:1040`):** Passed nonexistent `entryNode` and `edges` properties to `createGraphAgent(...)` instead of the DAG `dependsOn` field on `AiGraphAgentNode`.
3. **`generateMcpServerScaffold` (`src/valdevra/codegen.ts:1200`):** Imported a nonexistent standalone `createMcpFetchHandler(server)` function instead of calling `server.createFetchHandler()` on the `McpServer` instance.
4. **`packages/cli/README.md`:** Still contained `14` `npx @valdevra/cli` commands and `npm install -D @valdevra/cli @valdevra/core @valdevra/server` pointing to private internal packages instead of the single published `@valdevra/valdevra` package.

## Decision

1. **Fix all three broken AI scaffold generators in `src/valdevra/codegen.ts`:**
   - `generateAiToolScaffold`: Emit an inline typed `AiToolContext` literal using `ValdevraAiError` from `@valdevra/ai-core`.
   - `generateWorkflowScaffold` (`graph` mode): Replace `entryNode`/`edges` with `dependsOn: ['triage']` on the `resolve` node.
   - `generateMcpServerScaffold`: Remove `createMcpFetchHandler` import and call `server.createFetchHandler()`.
2. **Add permanent strict TypeScript gate for all generated code (`packages/cli/src/cli.test.ts`):**
   - Added content assertions on the generated `issue-refund` tool test, `release-check` graph workflow, and `workspace-tools` MCP server.
   - Added test 17 (`Phase 65`) compiling all `57` generated files from all `18` scaffold generators (both ISR and layout/action route modes, all `3` workflow modes) plus the full starter project under `tsc --strict` (`workspaceTestsCount: 418`).
3. **Align `packages/cli/README.md` with unified `@valdevra/valdevra`:**
   - Updated install and all `14` quickstart `npx` commands to `@valdevra/valdevra`.
4. **Sync analytics metadata (`ADR-254`, `adrCount: 245`):**
   - Updated `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-ANALYTICS.md`.
   - Kept honest repository/external gates unchanged (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, `89.3%` PRO Production Readiness).

## Consequences

- Every single scaffold generator (`18/18`, `57` emitted files including the starter project) is now verified to compile cleanly under `tsc --strict` during `@valdevra/cli` tests.
- All public quickstart/install commands in `packages/cli/README.md` match the published `@valdevra/valdevra` package.
