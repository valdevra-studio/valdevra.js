# ADR-262: `UNSAFE_KEYS` Consolidation onto `htmlInternals.ts`

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/{cli,rsc,rscClient,react,storage,testing,testHttp,ai/toolExecutor,ai/evals/eval,ai/evals/guardrails,ai/models/sse,ai/agents/llmAgent,ai/agents/session,ai/protocols/openapi,ai/protocols/mcp}.{ts,tsx}`, `packages/core/src/core.test.ts`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

Across `src/valdevra/`, 15 separate modules allocated identical module-local copies of `new Set(['__proto__', 'constructor', 'prototype'])` to guard against prototype pollution despite `src/valdevra/htmlInternals.ts:63` already exporting the canonical browser-safe `UNSAFE_KEYS` `Set`.

## Decision

1. **Consolidate all 15 exact 3-key `Set` definitions onto `src/valdevra/htmlInternals.ts`**:
   - AI modules (8): `ai/evals/eval.ts`, `ai/evals/guardrails.ts`, `ai/models/sse.ts`, `ai/agents/llmAgent.ts`, `ai/agents/session.ts`, `ai/protocols/openapi.ts`, `ai/protocols/mcp.ts`, `ai/toolExecutor.ts`.
   - Core/server/react/CLI modules (7): `rscClient.tsx`, `storage.ts`, `cli.ts`, `rsc.ts`, `testing.ts`, `testHttp.ts`, `react.tsx`.
   - Intentional supersets are preserved: `src/valdevra/codegen.ts:766` (includes `'host'`) and `src/valdevra/openapi.ts:276` (`RESERVED_CLIENT_METHODS`, includes client method names).
2. **Regression test**: Added `ADR-262` test in `packages/core/src/core.test.ts` verifying `UNSAFE_KEYS` membership (`__proto__`, `constructor`, `prototype`, not `host`) and asserting across all non-test `.ts`/`.tsx` files under `src/valdevra/` that `htmlInternals.ts` is the sole exact 3-key `Set` (with only `codegen.ts` and `openapi.ts` as larger supersets).

## Consequences

- Eliminated 15 redundant module-local `Set` allocations while preserving identical prototype-pollution filtering across browser, edge, Node.js, RSC, React SSR, storage, CLI, and AI subsystems.
- `htmlInternals.ts` remains zero-dependency and browser-safe (`0` `node:*` imports).
- Workspace tests advance from `425` to **`426`** (`400` core/packages + `22` react + `4` unified `@valdevra/valdevra`).
- Total ADR count advances from `252` to **`253`** (`snap-0002-adr-262`, `323` verified Markdown files). External/manual gates remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
