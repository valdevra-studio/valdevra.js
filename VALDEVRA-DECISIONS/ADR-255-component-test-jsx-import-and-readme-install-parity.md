# ADR-255: Component Test JSX Import Fix, 22-Suite Generated Execution Gate & Internal README Parity

- **Status:** Accepted
- **Date:** 2026-12-26
- **Related:** `ADR-252`, `ADR-253`, `ADR-254`

## Context

Executing all `22` generated test suites from the `18` scaffold generators plus the full starter project (`Phase 65` follow-up) via `tsx --test`, and auditing all `10` internal workspace READMEs, identified two concrete gaps:

1. **Runtime crash in `generateComponentScaffold` (`src/valdevra/codegen.ts:606`):**
   - The generated component file (`src/components/<Name>.tsx`) included `import React from 'react';`, but the generated test file (`src/tests/<slug>.component.test.tsx`) omitted it, causing `ReferenceError: React is not defined` when executed with `tsx --test` (`21/22` passed before the fix).
2. **Stale private-package install commands in `10` internal workspace READMEs:**
   - `packages/{core,server,react,types,ai-core,ai-models,ai-agents,ai-memory,ai-protocols,ai-evals}/README.md` still instructed users to run `npm install @valdevra/<private-pkg>` even though only unified `@valdevra/valdevra` is public.

## Decision

1. **Add `import React from 'react';` to `generateComponentScaffold`'s generated test file** in `src/valdevra/codegen.ts`.
2. **Execute all `22` generated test files inside `Phase 65` (`packages/cli/src/cli.test.ts`):**
   - Immediately after strict `tsc` compiles all `57` emitted files, run `tsx --test` across all `22` generated `*.test.ts` / `*.test.tsx` files (`22/22` pass).
3. **Align all `10` internal workspace README `## Install` sections to `@valdevra/valdevra`:**
   - Clearly state each package is a private internal workspace distributed via its unified `@valdevra/valdevra` subpath export (while preserving executable TS/TSX quickstart fences verified by `docs:check`).
4. **Reconcile analytics snapshot metadata (`ADR-255`, `adrCount: 246`):**
   - Updated `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-ANALYTICS.md`.
   - Kept honest repository/external gates unchanged (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`, `89.3%` PRO Production Readiness).

## Consequences

- Every single scaffold generator (`18/18`, `57` files) is now both **strictly typechecked** and **executed end-to-end (`22/22` generated tests)** on every `@valdevra/cli` test run.
- All `11` internal workspace READMEs (`cli` + `core`/`server`/`react`/`types`/`ai-*`) consistently direct users to the single published `@valdevra/valdevra` package.
