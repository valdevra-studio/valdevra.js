# ADR-391: Docs Shell Quoted/`npx` Flag Guards & `bump-version` SemVer `0.x`/Peer Guards

- **Status:** Accepted (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `scripts/check-docs-shell.mjs`, `scripts/check-docs.test.mjs`, `scripts/bump-version.mjs`, `scripts/workflows.test.mjs`, `CHANGELOG.md`, analytics & status records

## Context

An audit of the remaining documentation-verification and release scripts (`scripts/check-docs.mjs`, `scripts/check-docs-shell.mjs`, `scripts/check-docs-examples.mjs`, `scripts/check-declarations.mjs`, `scripts/bump-version.mjs`, `scripts/publish-packages.mjs`, `scripts/release-changelog.mjs`) alongside `packages/valdevra/README.md`, `packages/valdevra/package.json`, and `docs/CORE_SDK.md` confirmed `dist/cli/bin.js` `0o755` permissions, `"prepack": "npm run build"`, and `37` public exports, and surfaced two small script edge-case gaps:

1. `scripts/check-docs-shell.mjs` did not strip quotes around package names or script paths, missed `npm run-script <name>`, and skipped `npx` invocations with leading flags (`-y`, `--yes`, `-p`, `--package=`) when checking private `@valdevra/*` package references.
2. `scripts/bump-version.mjs` computed `^0.0.0` for `0.x.y` releases instead of the SemVer-correct `^0.<minor>.0`, and `updateInternalPeerRanges()` did not reject malformed non-plain-object `peerDependencies` values.

## Decision

1. Update `scripts/check-docs-shell.mjs` with `stripQuotes()`, `npm run-script` detection, quoted `node "scripts/..."` path checks, and `extractNpxPackageTargets()` for flagged `npx` invocations; extend `scripts/check-docs.test.mjs` (`20` checked commands in the unit fixture).
2. Update `scripts/bump-version.mjs` to emit `^0.<minor>.0` for `0.x` versions and throw on non-plain-object `peerDependencies`; add regression assertions in `scripts/workflows.test.mjs` (`13/13` tests).
3. Synchronize `CHANGELOG.md`, `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `docs/CAPABILITY_AUDIT.md`, and `VALDEVRA-*.md` to `ADR-391` (`382` ADRs, `452` Markdown docs, `snap-0002-adr-391`).

## Consequences

- Documentation shell checks catch quoted, `npm run-script`, and flagged `npx` references to unpublished `@valdevra/*` packages or missing scripts.
- Release version bumping handles SemVer `0.x` ranges and malformed `peerDependencies` fail-closed.
- Zero runtime or `@valdevra/core` browser bundle impact.
- External gates (`gitAvailable: false`, hosted Ubuntu CI, live npm publish, `pnpm`, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests) remain honestly open.
