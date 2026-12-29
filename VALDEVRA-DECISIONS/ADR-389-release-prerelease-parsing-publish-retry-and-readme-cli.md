# ADR-389: Release Workflow Prerelease Parsing, Publish Confirmation Retry & README CLI Parity

- **Status:** Accepted & Verified (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `.github/workflows/release.yml`, `.github/workflows/publish.yml`, `README.md`, `CHANGELOG.md`, `scripts/workflows.test.mjs`, and synchronized analytics/status docs

## Context

Auditing `.github/workflows/{ci,release,publish}.yml`, `.github/dependabot.yml`, `README.md`, and `CONTRIBUTING.md` revealed three concrete parity and reliability gaps:

1. **`.github/workflows/release.yml` misclassified SemVer build metadata containing `-` as a prerelease.** Line 74 checked `version.includes('-')` without stripping `+build` metadata first, diverging from `isPrereleaseVersion()` in `scripts/publish-packages.mjs` (`ADR-381`). A version like `1.2.0+build.1-foo` would be marked `--prerelease` on GitHub Releases even though npm publishing treats it as stable `latest`.
2. **`.github/workflows/publish.yml` had no propagation retry on post-publish `npm view`.** Immediately after `npm publish` succeeds, registry CDN lag can briefly return `E404`, causing a spurious failed confirmation step.
3. **`README.md` listed only 15 of the 22 live `@valdevra/cli` commands**, missing `init`, `analyze`, `format`, `upgrade`, `docs`, `info`, and `test` that were already synced into `ARCHITECTURE.md` and `COMPATIBILITY.md` in `ADR-384`.

## Decision

1. **Align `IS_PRE` parsing in `.github/workflows/release.yml`:** Use `.version.split('+', 1)[0].includes('-')` to match `scripts/publish-packages.mjs`.
2. **Add a 3-attempt retry loop (5-second delay) around `npm view "valdevra@${VERSION}"`** in `.github/workflows/publish.yml`, still exiting `1` if all attempts fail.
3. **Sync the full 22-command CLI list in `README.md`.**
4. **Add regression assertions in `scripts/workflows.test.mjs`** for both workflow changes and update `CHANGELOG.md`, analytics, and status docs to **`ADR-389`** (`380` ADRs, `450` verified Markdown docs).

## Consequences

- GitHub Release prerelease flags now match npm dist-tag inference across all valid SemVer strings (including `+build` metadata containing hyphens).
- Post-publish metadata confirmation tolerates brief npm CDN replication lag without hiding persistent failures.
- `README.md` matches `ARCHITECTURE.md`, `COMPATIBILITY.md`, and `src/valdevra/cli.ts`.
- Zero impact on `@valdevra/core` browser bundle weight or public runtime APIs.
- All external verification gates remain unchanged and truthfully reported (`gitAvailable: false`, `pnpm`, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests).
