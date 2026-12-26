# ADR-256: `valdevra init` Unified Import Parity, Scoped `npx @valdevra/valdevra` UI Commands, and Private-Workspace Advisories

- **Status:** Accepted
- **Date:** 2026-12-26
- **Scope:** `src/valdevra/config.ts`, `src/valdevra/cli.ts`, `src/components/CliView.tsx`, `src/components/ProWorkbenches.tsx`, `packages/cli/src/cli.test.ts`, `packages/react/src/react.test.tsx`, `scripts/test-production-server.mjs`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, status & analytics docs

## Context

An onboarding and packaging audit after `ADR-255` (alongside a passing `npm run pack:check` across all 12 workspace tarballs, with `@valdevra/valdevra` at `2,267,908 B` packed / `10,480,072 B` unpacked / `369` files) surfaced four real developer-experience defects:

1. **`valdevra init` emitted a broken `valdevra.config.ts` import and a private package pin.** `initValdevraProject` copied `valdevra.config.ts` from `generateProjectFiles`, which imports `defineConfig` from `./src/lib/valdevra-core.ts`—a local shim that `init` never copies. It also injected private `@valdevra/core` into `package.json` and generated `src/modules/app.module.ts` importing from `@valdevra/core`.
2. **UI CLI command presets used unscoped `npx valdevra ...`.** All 12 workflow recipes in `CliView` (`CLI_COMMAND_RECIPES`) and the `Edge & Cloud Platform CLI Deployer` command in `ProWorkbenches.tsx` referenced `npx valdevra`, whereas the published package is `@valdevra/valdevra` (with bin `valdevra`).
3. **Scaffold missing-package hints suggested `npm install @valdevra/core` / `@valdevra/server`.** Because the 11 internal workspaces are `"private": true`, running those install commands against npm would fail.
4. **`valdevra info` did not identify `@valdevra/valdevra` as the public package.** It listed only the 11 private workspace packages without distinguishing the unified public distribution.

## Decision

1. **Optional import path in `generateConfigSource`**: Added `importPath = './src/lib/valdevra-core.ts'` so offline starter exports (`generateProjectFiles`) remain unchanged while `initValdevraProject` emits `valdevra.config.ts` importing `defineConfig` from `@valdevra/valdevra`.
2. **Consistent unified package in `initValdevraProject`**: Passed `coreImportPath: '@valdevra/valdevra'` to `generateModuleScaffold({ moduleName: 'app' })`, and injected `'@valdevra/valdevra': '^1.1.2'` when creating `package.json` or running `--force` (skipping if either `@valdevra/valdevra` or `@valdevra/core` is already declared).
3. **Accurate CLI hints & `valdevra info` output**: Updated `writeAndReportScaffold` to note that referenced workspace packages are private and direct published consumers to `npm install @valdevra/valdevra` (while preserving exact missing-package detection), and updated `valdevra info` to lead with `Public Package: @valdevra/valdevra` and mark the 11 internal packages as private.
4. **Scoped `npx @valdevra/valdevra` across Studio UI**: Updated all 12 preset recipes in `src/components/CliView.tsx` and the deployer command in `src/components/ProWorkbenches.tsx`, adding negative regression guards (`!includes('npx valdevra ')`) in `packages/react/src/react.test.tsx`.

## Consequences

- `valdevra init` now produces immediately valid `valdevra.config.ts`, `src/modules/app.module.ts`, and `package.json` targeting the single public package `@valdevra/valdevra` with zero dangling local imports.
- Every Studio UI CLI command snippet (`OverviewView`, `CliView`, `MultiTenancyCloudWorkbench`) consistently invokes `npx @valdevra/valdevra`.
- Total ADR count advances to `247` (`snap-0002-adr-256`). Honest external/manual gates (`gitAvailable: false`, `hostedCiVerified: false`, `npmPublished: false`) remain unchanged at `89.3%` PRO Production Readiness (`PRO-4`) and `100.0%` baseline functional completeness.
