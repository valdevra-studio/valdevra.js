# ADR-387: Docs Shell Verification — Private Workspace Install, Multi-Flag `pipefail`, and Subshell Guards

- **Status:** Accepted & Verified (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `scripts/check-docs-shell.mjs`, `scripts/check-docs.test.mjs`, `CHANGELOG.md`, and synchronized analytics/status docs

## Context

Following the release/build script hardening in `ADR-386`, auditing `SECURITY.md`, `packages/valdevra/README.md`, `scripts/publish-packages.mjs`, `scripts/clean.mjs`, `scripts/build-server.mjs`, `scripts/check-docs.mjs`, `scripts/check-docs-examples.mjs`, and `scripts/check-docs-shell.mjs` revealed three verification blind spots in `scripts/check-docs-shell.mjs`:

1. **Private `@valdevra/*` packages were allowed in documented install/npx commands.** Because `checkShellExamples()` added every directory under `packages/*/package.json` to `workspacePackages` without checking `manifest.private`, a doc instructing users to run `npm install @valdevra/core` or `npx @valdevra/cli` would pass `npm run docs:check` even though all 11 internal `@valdevra/*` workspaces are `"private": true` and never published to npm.
2. **Multi-flag `set ... -o pipefail` bypassed the POSIX check.** The previous regex (`/\bset\s+(?:-[a-zA-Z]*o|-o)\s+pipefail\b/`) missed forms like `set -e -o pipefail` and `set -o errexit -o pipefail`, and was not anchored to command start (allowing false positives inside `echo` strings).
3. **Subshell-wrapped commands could retain leading `(` or trailing `)`.** Commands like `( set -eu; npm run missing)` were not unwrapped before validating `npm run` script names. Also `npm i` and `npm add` aliases were skipped.

## Decision

1. **Track `privateWorkspacePackages` in `scripts/check-docs-shell.mjs`:** Reject `npm install`, `npm i`, `npm add`, and `npx` references targeting any `private: true` `@valdevra/*` package, directing authors to unscoped `valdevra`.
2. **Broaden and anchor `pipefail` detection:** Match `/^set\s+(?:[^\n]*\s)?(?:-[a-zA-Z]*o|-o)\s+pipefail\b/` after stripping outer subshell parentheses `(` / `)`.
3. **Extend `scripts/check-docs.test.mjs`:** Cover `npm i @valdevra/internal`, `npx @valdevra/internal`, `set -e -o pipefail`, `set -o errexit -o pipefail`, `( set -eu; npm run missing)`, and non-matching `echo "set -o pipefail is unsupported"`.
4. **Update `CHANGELOG.md`:** Extend the `1.1.2` summary entry to reflect `ADR-368`–`ADR-387` (`448` verified Markdown docs).

## Consequences

- `npm run docs:check` now prevents future documentation regressions that suggest installing unpublished private `@valdevra/*` packages or using non-POSIX `set -o pipefail` variants.
- Zero impact on `@valdevra/core` browser bundle weight or public runtime APIs.
- All external verification gates remain unchanged and truthfully reported (`gitAvailable: false`, `pnpm`, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests).
