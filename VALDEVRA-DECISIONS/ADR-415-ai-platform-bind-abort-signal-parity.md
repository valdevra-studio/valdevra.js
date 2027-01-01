# ADR-415: Complete AI Platform `bindAbortSignal()` Adoption & Baseline Server Test Fix

- **Status:** Accepted
- **Date:** 2026-12-31
- **Release:** `1.1.2` (prepared source release)

## Context
Following `ADR-413` (`@valdevra/core` + `workflow.ts`) and `ADR-414` (`@valdevra/react` + `@valdevra/server` non-AI modules), a verification audit of the live `ADR-414` repository baseline identified:

1. **Broken `ADR-414` server regression check:** `packages/server/src/server.test.ts` awaited neither `hub.createSseSubscription(...)` call on lines 19082/19085, causing `build:packages`, `typecheck:strict`, `test:compatibility`, and `test:workspaces` (`602/603`) to fail.
2. **Remaining raw `AbortSignal.addEventListener` / `removeEventListener` sites across all four AI runtime layers (`@valdevra/ai-core`, `@valdevra/ai-models`, `@valdevra/ai-agents`, `@valdevra/ai-protocols`):**
   - `src/valdevra/ai/context.ts` (`createInvocationContext()`)
   - `src/valdevra/ai/toolExecutor.ts` (`createAbortRace()`)
   - `src/valdevra/ai/models/resilience.ts` (`sleep()`)
   - `src/valdevra/ai/agents/runner.ts` (`combineSignals()`)
   - `src/valdevra/ai/agents/orchestration.ts` (`mergeSignal()`)
   - `src/valdevra/ai/protocols/security.ts` (`combineAbortSignals()`)
   - `src/valdevra/ai/protocols/mcp.ts` (`tools/call` timeout & abort race)
   - `src/valdevra/ai/protocols/a2a.ts` (`handleStreamJsonRpc()` external signal and `createFetchHandler()` `message/stream` request signal — including cleanup on stream `cancel()`)

   Caller-provided minimal `{ aborted }` signal stubs lacking DOM `EventTarget` methods threw unhandled `TypeError`s across these entrypoints, and `a2a.ts` stream `cancel()` did not detach `request.signal` listeners immediately when the peer canceled mid-stream.

## Decision
1. Repair `packages/server/src/server.test.ts` (`ADR-414` test) by awaiting both `hub.createSseSubscription(...)` calls and closing the test hub cleanly.
2. Adopt shared `bindAbortSignal()` from `src/valdevra/runtimeInternals.ts` across `context.ts`, `toolExecutor.ts`, `resilience.ts`, `runner.ts`, `orchestration.ts`, `security.ts`, `mcp.ts`, and `a2a.ts` (including deterministic stream `cancel()` unbinding in `a2a.ts`), completing 100% repo-wide external `AbortSignal` binding parity with zero `@valdevra/core` browser gzip impact (`149.97 KB` gzip).
3. Add 4 regression tests (`packages/ai-core`, `packages/ai-models`, `packages/ai-agents`, `packages/ai-protocols`, bringing total workspace tests from `635` to `639`) and synchronize analytics snapshot defaults (`ADR-415`, `406` ADRs, `639` workspace tests), `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `CHANGELOG.md`, and live `VALDEVRA-*` / `docs/CAPABILITY_AUDIT.md` status tracking files.

## Verification
- Verified with `npm run build:packages`, `npm run typecheck:strict`, `npm run check:declarations`, `npm test` (`71/71`), `npm run test:workspaces` (`639/639`), `npm run test:compatibility` (`53/53`), `npm run docs:check`, `npm run workflows:check` (`13/13`), `npm run pack:check` (`npm`, `bun@1.4.5`, `yarn@1.22.22`), `npm run build && npm run test:production-server`, `node scripts/publish-packages.mjs --dry-run`, strict CLI `audit universal` / `lint` / `audit a11y/seo/security`, `compile_applet`, and `lint_applet`.
- Open external/environment limits unchanged: no `.git` metadata in workspace, `pnpm` not installed in container, hosted CI / npm publish / external provider integrations / Dependabot / manual cross-browser & screen-reader sweeps remain open.
