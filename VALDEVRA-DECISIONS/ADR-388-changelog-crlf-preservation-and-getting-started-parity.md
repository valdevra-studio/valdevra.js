# ADR-388: Changelog CRLF Preservation & Getting Started Release Gate Parity

- **Status:** Accepted & Verified (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `scripts/release-changelog.mjs`, `scripts/workflows.test.mjs`, `docs/GETTING_STARTED.md`, and synchronized analytics/status docs

## Context

Continuing the documentation and manual release audit (`ADR-383`–`ADR-387`), reviewing `docs/DEPENDENCIES.md`, `docs/GETTING_STARTED.md`, `docs/PERFORMANCE.md`, `scripts/release-changelog.mjs`, `scripts/bump-version.mjs`, `scripts/test-compatibility.mjs`, `package.json`, and `packages/valdevra/package.json` surfaced two small real issues:

1. **`scripts/release-changelog.mjs` inserted bare LF (`\n`) lines into CRLF (`\r\n`) files.** Windows contributors checking out `CHANGELOG.md` with CRLF endings would get mixed line endings after running `release-changelog.mjs` (both automated and `--manual`).
2. **`docs/GETTING_STARTED.md` instructed contributors to run redundant duplicate gates.** Section 6 listed `typecheck:strict`, `test:workspaces`, `test:compatibility`, and `docs:check` immediately before `release:dry-run`, even though `release:dry-run` already executes all of them (directly or via `test:compatibility`).

## Decision

1. **Preserve detected EOL in `updateChangelogForRelease()` (`scripts/release-changelog.mjs`):** Detect `markdown.includes('\r\n') ? '\r\n' : '\n'` and join the inserted section lines with the matching line ending.
2. **Add regression coverage in `scripts/workflows.test.mjs`:** Assert that CRLF input receives no bare LF newlines when prepending a manual release section.
3. **Streamline `docs/GETTING_STARTED.md` Section 6:** Present `typecheck:strict`, `test:workspaces`, and `docs:check` as fast inner-loop checks while recommending a single `npm run release:dry-run` as the full pre-release gate, accurately listing everything it executes.

## Consequences

- Running `node scripts/release-changelog.mjs <version> --manual` preserves clean line endings on both POSIX and Windows checkouts.
- Contributors following `docs/GETTING_STARTED.md` avoid running expensive suites twice before a release.
- Zero impact on `@valdevra/core` browser bundle weight or public runtime APIs.
- All external verification gates remain unchanged and truthfully reported (`gitAvailable: false`, `pnpm`, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests).
