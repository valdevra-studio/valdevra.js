# ADR-380: Native Bun `1.4.5` Support in `valdevra test` & Full Workspace Test Parity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Valdevra.js Engineering
- **Supersedes:** —
- **Related:** `ADR-306`, `ADR-368`, `ADR-369`

## Context

Running the live workspace test suites under **Bun `1.4.5`** after `ADR-368`–`ADR-379` passed `384/384` tests across `types`, `valdevra`, `core`, all 6 `ai-*` packages, `react`, and `workflows`, plus `202/202` tests in `server` — but revealed **3 failures** in `packages/cli/src/cli.test.ts`:

1. `src/valdevra/cli.ts` (`valdevra test`) unconditionally passed Node-only flags (`--import`, `--test`, `--test-name-pattern=...`, `--test-concurrency=...`, `--test-reporter=...`, `--test-timeout=...`, `--test-only`) to `process.execPath`. When invoked under Bun, `bun --test` fails with `Cannot use test outside of the test runner. Run "bun test" to run tests.`
2. Three CLI tests in `packages/cli/src/cli.test.ts` spawned `process.execPath` with Node-only `--test` / `tsxBin --test` flags or asserted `runner === 'node'` / `'node+tsx'`.

## Decision

1. **`src/valdevra/cli.ts`**: Detect `isBunRuntime = Boolean((process.versions as Record<string, unknown>).bun)` in `valdevra test`. When running under Bun, set `runner = 'bun'` and emit `bun test` with Bun-compatible flags (`--test-name-pattern <p>`, `--concurrency <n>`, `--timeout <ms>`, `--only`, and `--reporter=junit` when requested). Node.js (`node` / `node+tsx`) behavior remains completely unchanged.
2. **`packages/cli/src/cli.test.ts`**: Branch runner assertions and spawned test invocations on `process.versions.bun` so all 26 CLI tests pass natively under both Node.js and Bun `1.4.5`. (Bun prints test summaries to `stderr`, so the `--filter` JSON check asserts across `stdout` + `stderr`.)
3. Sync analytics snapshots and docs to `ADR-380` (`371` ADRs, `441` Markdown docs, `603` workspace tests, `snap-0002-adr-380`).

## Consequences

- `valdevra test` now works out of the box on both **Node.js** and **Bun `1.4.5`**, with zero `@valdevra/core` browser bundle impact (`153,595 B` gz <= `153,600 B`).
- All 12 workspace packages plus `workflows.test.mjs` run green under both Node `v22.24.0` and Bun `1.4.5` (Deno remains explicitly excluded).
