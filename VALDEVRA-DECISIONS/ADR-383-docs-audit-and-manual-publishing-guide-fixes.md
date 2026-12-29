# ADR-383: Docs Audit, Manual npm/GitHub Publishing Fixes & Release Script Parity

- **Status:** Accepted
- **Date:** 2026-12-29
- **Supersedes / Related:** Extends `ADR-381` and `ADR-382` (under **Master Engineering Directive V8.0**)

## Context

Following `ADR-382`'s release-script atomicity and fail-closed `dist/cli/bin.js` hardening, a full audit of `docs/PUBLISHING.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `scripts/bump-version.mjs`, and `.github/workflows/publish.yml` uncovered concrete manual publishing hazards, outdated statements, and minor validation parity gaps:

1. `docs/PUBLISHING.md` still described `dist/cli/bin.js` as validated "when present" rather than fail-closed on missing/empty binaries.
2. `docs/PUBLISHING.md` Section 5B instructed running `npm run release:dry-run` followed by `npm run publish:dry-run`, executing the entire release gate twice because `publish:dry-run` already invokes `npm run release:dry-run`.
3. `docs/PUBLISHING.md` Section 4C used bare `exit 1` on tag collisions (closing interactive terminals when pasted directly) and lacked `git status --short` / `git diff --staged --stat` preview before committing.
4. `docs/PUBLISHING.md` Sections 4D and 5B wrote tarballs to hardcoded `/tmp/${TARBALL}` instead of `mktemp -d` with cleanup, and Section 5B's stray `.ts` check produced silent output without explicit pass/fail reporting.
5. `docs/PUBLISHING.md` Section 4E omitted the `.sha256` checksum asset; Section 5A lacked `|| true` on `npm view valdevra` (`E404` exits `1`, aborting `set -e` scripts) and kept a stale past-tense availability note.
6. `docs/PUBLISHING.md` Section 5C's granular token note lacked explicit `NODE_AUTH_TOKEN` / non-`--trusted` guidance, Section 5D lacked an isolated `package.json` inside `TMP_DIR`, Section 6C omitted `ADR-382` preflight invariants, and Section 9's `EOTP` row contained backwards 2FA bypass wording.
7. `README.md` passed the already-current version (`1.1.2`) to `npm run version:packages` and invoked `node scripts/publish-packages.mjs --dry-run` without first running `npm run build:packages`.
8. `CONTRIBUTING.md` did not distinguish root `npm run lint` (`tsc --noEmit`) from `valdevra lint` (run inside `npm run release:dry-run`).
9. `scripts/bump-version.mjs` validated `--pre` identifiers with `/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/`, allowing malformed trailing or double dots (`next.`, `next..alpha`) to pass until later SemVer rejection.
10. `.github/workflows/publish.yml` still parsed npm's version via `Number.parseInt` instead of matching `isNpmVersionTrustedReady()` in `scripts/publish-packages.mjs` (stripping `+build`/`-pre` metadata and verifying strict `/^\d+$/` segments).

## Decision

1. Repair all 10 findings across `docs/PUBLISHING.md`, `README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `scripts/bump-version.mjs`, `.github/workflows/publish.yml`, and `scripts/workflows.test.mjs`.
2. Verify the local tarball inspection pipeline end-to-end inside an isolated `mktemp -d` directory without pushing to GitHub or publishing to npm.
3. Synchronize analytics metadata (`snap-0002-adr-383`, `374` ADRs, `444` Markdown docs) across `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, and `VALDEVRA-*.md`.

## Consequences

- **Zero `@valdevra/core` browser bundle impact** (no runtime or core subpath files modified).
- Manual GitHub and npm publishing instructions are safer for interactive shells, non-redundant, POSIX-portable, and aligned with `ADR-382` fail-closed guards and strict 2FA security practices.
- All `scripts/bump-version.mjs` prerelease inputs and `.github/workflows/publish.yml` npm OIDC version checks agree fail-closed with `scripts/publish-packages.mjs`.
- **Open external/manual gates remain honestly open:** `gitAvailable: false` (`.git` absent in container), `pnpm`, hosted Ubuntu CI execution, live npm publish of `valdevra@1.1.2`, GitHub Dependabot alert activation, live AI/cloud provider keys, manual assistive-tech/cross-browser sweeps, external soak tests, and the documented `valdevra` vs `valdevra-studio` repository URL note in `VALDEVRA-COMPATIBILITY.md`.
