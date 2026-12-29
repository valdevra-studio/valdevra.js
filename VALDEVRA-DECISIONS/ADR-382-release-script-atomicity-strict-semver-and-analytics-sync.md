# ADR-382: Release Script Atomicity, Strict SemVer Validation & Analytics Drift Sync

- **Status:** Accepted & Verified
- **Date:** 2026-12-29
- **Directive:** Master Engineering Directive V8.0
- **Bundle Impact:** Zero `@valdevra/core` browser bundle impact

## Context

An audit of the live workspace at `ADR-381` (after recent `ADR-368`–`ADR-381` unscoped `valdevra` and manual publishing work) surfaced five concrete release-tooling defects and two documentation/telemetry drift issues:

1. `scripts/bump-version.mjs`:
   - `SEMVER_RE` accepted malformed versions such as `1.2.3-`, `1.2.3+`, `1.2.3-alpha..1`, and leading-zero core numbers (`01.2.3`).
   - `computeNextVersion()` parsed core digits via `Number.parseInt`, accepting garbage suffixes such as `1abc.2.3`.
   - `bumpWorkspaceVersion()` wrote the 12 workspace manifests sequentially before validating `runtime.ts` and `codegen.ts`, allowing partial repo mutations when a later file failed validation.
2. `scripts/publish-packages.mjs`:
   - `isNpmVersionTrustedReady()` did not strip `+build` metadata and used `Number.parseInt`, accepting malformed strings such as `'11.5.1beta'`.
   - `validatePublishManifest()` did not validate `pkg.version` against `SEMVER_RE` or reject array/non-object `publishConfig`, `repository`, `bin`, `exports`, `dependencies`, `peerDependencies`, or `optionalDependencies`.
   - `validatePrivateInternalManifest()` accepted array manifests.
   - `assertPublishFilesReady()` silently skipped CLI binary verification when `dist/cli/bin.js` did not exist on disk.
3. `scripts/release-changelog.mjs`:
   - `updateChangelogForRelease()` used substring `markdown.includes(heading)` instead of a line-anchored heading regex and did not guard `typeof nextVersion === 'string'`.
4. `src/valdevra/analytics/snapshots.ts` & `src/valdevra/analytics/analytics.test.ts`:
   - `DEFAULT_VERIFICATION_EVIDENCE.workflowTestsPassed` remained drifted at `9` after `ADR-381` expanded `npm run workflows:check` to `12` passing tests.
5. `VALDEVRA-IMPLEMENTATION-STATUS.md`:
   - Section 3 (`Master Architecture Verification Summary`) remained drifted at `ADR-372` (`363` ADR files).

## Decision

1. Upgrade `SEMVER_RE` in `scripts/bump-version.mjs` to enforce canonical core digits and non-empty dotted prerelease/build identifiers, enforce strict `/^\d+$/` segments in `computeNextVersion()`, and validate all 12 manifests plus `runtime.ts` and `codegen.ts` in Phase 1 before writing any files in Phase 2.
2. Tighten `scripts/publish-packages.mjs` with `isPlainObject()` guards, `pkg.version` SemVer validation, strict numeric/build-stripped `isNpmVersionTrustedReady()`, and fail-closed missing-binary rejection in `assertPublishFilesReady()`.
3. Guard `typeof nextVersion === 'string'` and use a line-anchored heading regex in `scripts/release-changelog.mjs`.
4. Sync `DEFAULT_VERIFICATION_EVIDENCE.workflowTestsPassed` to `12`, `latestAdr` to `ADR-382`, `adrCount` to `373`, and reconcile all authoritative status docs (including the stale `ADR-372` footer in `VALDEVRA-IMPLEMENTATION-STATUS.md`).

## Verification

- Expanded `scripts/workflows.test.mjs` with assertions covering malformed SemVer inputs, non-numeric npm versions, missing CLI binary rejection, array manifest fields, prose heading mentions, and atomic `bumpWorkspaceVersion()` failure rollback.
- Expected counts: `12` workflow tests, `603` workspace tests, `71` root tests, `53` compatibility tests, `8` docs tests, `373` ADR files, `443` Markdown files, zero `@valdevra/core` browser bundle impact.
- External and manual release gates remain honestly open (`gitAvailable: false`, `pnpm`, hosted Ubuntu CI, npm publish, Dependabot, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests; **89.3%** PRO Production Readiness).
