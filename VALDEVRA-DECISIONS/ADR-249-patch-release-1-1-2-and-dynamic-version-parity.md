# ADR-249: Patch Release 1.1.2 & Dynamic Runtime Version Parity

- **Status**: Accepted (`VERIFIED` locally; npm publication remains an external authorization step)
- **Date**: 2026-12-25
- **Supersedes / Extends**: Release baseline from `ADR-062` (`1.1.1`) and hardening/analytics phases through `ADR-248` (`Phases 182–228`)

## Context

Between `1.1.1` (`ADR-062`) and `ADR-248`, Valdevra.js accumulated `Phases 182–228` covering HTML5/SVG/URL authority parity, fail-closed JSON depth guards, shared `htmlInternals.ts` and `runtimeInternals.ts` deduplication, SSR/streaming/`ErrorBoundary`/scheduler cleanup parity, API/OpenAPI/CSRF/compiler/upload hardening, and the zero-core-overhead PRO Maturity Analytics & Snapshot Engine (`src/valdevra/analytics/`). Continuing to label the live prepared source release `1.1.1` under-reported a substantial security and maturity update, and several components/tests/analytics defaults still hardcoded `'1.1.1'` literals instead of consuming `VALDEVRA_RELEASE`.

## Decision

1. **Patch Version Bump (`1.1.1` -> `1.1.2`) via `npm run version:packages -- 1.1.2`**:
   - Bumped all `11` publishable `@valdevra/*` workspace packages (`packages/*/package.json`) and synchronized internal `peerDependencies` ranges to `^1.1.2` (`0` external runtime dependencies, `0` `workspace:` leaks).
   - Updated `VALDEVRA_SDK_VERSION` and `VALDEVRA_RELEASE` in `src/valdevra/runtime.ts` to `'1.1.2'`.
2. **Dynamic `VALDEVRA_RELEASE` Parity Across Runtime, UI, Analytics & CLI Tests**:
   - Replaced hardcoded `'1.1.1'` in `ProWorkbenches.tsx` (`NativeViewWorkbench` release manifest) and `packages/cli/src/cli.test.ts` with `VALDEVRA_RELEASE` imported from `runtime.ts`.
   - Wired `resolveHonestRepositoryMetadata()` (`src/valdevra/analytics/snapshots.ts`) to default `releaseVersion` to `VALDEVRA_RELEASE` (`'1.1.2'`) and advance live audit defaults to `ADR-249` (`240` ADRs), while preserving `releaseVersion: '1.1.1'` on the historical `ADR-243` baseline (`snap-0001-adr-243`).
3. **Documentation & Release Changelog Synchronization**:
   - Added the prepared `1.1.2` entry in `CHANGELOG.md` summarizing `Phases 182–229`.
   - Synchronized `README.md`, `COMPATIBILITY.md`, `docs/{CORE_SDK,DEPENDENCIES,CAPABILITY_AUDIT}.md`, and all `VALDEVRA-*.md` specifications to `1.1.2` and `ADR-249`.

## Consequences

- Future patch bumps via `npm run version:packages -- <x.y.z>` automatically propagate through `ProWorkbenches.tsx`, `src/valdevra/analytics/`, and `@valdevra/cli` tests without manual literal edits.
- All local workspace, compatibility, pack, documentation, CLI, and production smoke gates re-verify cleanly under `1.1.2`, while hosted CI runs and external npm registry publication remain explicitly tracked external gates (`PRO-4`).
