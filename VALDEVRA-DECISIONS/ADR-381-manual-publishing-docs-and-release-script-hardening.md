# ADR-381: Complete Manual Publishing Guide & Release Script Hardening

- **Status:** Accepted
- **Date:** 2026-12-29
- **Deciders:** Valdevra.js Engineering
- **Supersedes:** —
- **Related:** `ADR-368`, `ADR-369`, `ADR-379`, `ADR-380`

## Context

Preparing for the first manual GitHub push, GitHub Release, and npm publication of the unified unscoped **`valdevra`** package (`1.1.2`) surfaced several gaps and silent-failure bugs across the publishing documentation and release helper scripts:

1. `docs/PUBLISHING.md` documented automated GitHub Actions + npm Trusted Publishing (OIDC) workflows, but lacked complete step-by-step instructions for manual GitHub publishing (initial `git init`/push, release commits, safe annotated tag checks, `gh release create`, Web UI releases, and checksummed tarball attachments) and manual npm publishing (account/2FA checks, tarball audit, dist-tags, post-publish integrity verification, rollback/deprecation, and troubleshooting).
2. `scripts/bump-version.mjs` still matched `const sdkVersion = spec.sdkVersion ?? '^...';`, silently failing to update `src/valdevra/codegen.ts` after it wrapped the expression in `escapeSingleQuoted(...)`, and ignored missing `--pre` values, unknown flags, extra positional arguments, and `--pre` paired with explicit SemVer.
3. `scripts/publish-packages.mjs` did not strip SemVer `+build` metadata in `inferDistTag()`, lacked a guard against accidentally publishing prerelease versions to `latest`, duplicated `npm --version` resolution instead of reusing `execNpm`, and skipped non-empty `README.md`/`LICENSE` and LF-shebang `dist/cli/bin.js` preflight checks.
4. `scripts/release-changelog.mjs` did not validate `YYYY-MM-DD` calendar dates and always emitted `Automated Release` headings even when run manually.
5. `.gitignore` omitted `.npmrc`, `.gitattributes` omitted `packages/valdevra/dist/cli/bin.js text eol=lf`, and `README.md`, `CONTRIBUTING.md`, and `CHANGELOG.md` retained minor stale `@valdevra/*` publishing copy.

## Decision

1. **`docs/PUBLISHING.md`**: Expand into a complete manual + automated publishing guide covering first-time GitHub push, local release prep (`--manual`), fail-closed tag checks, `gh` CLI and Web UI releases, interactive 2FA npm publishing (`npm 10.x`/`11.x` vs `--trusted` requiring `npm >= 11.5.1`), POSIX-portable tarball audits, post-publish integrity/signature verification, maintenance/recovery, and troubleshooting.
2. **`scripts/bump-version.mjs`**: Preserve `escapeSingleQuoted(...)` when bumping `src/valdevra/codegen.ts`, fail closed if expected `runtime.ts` / `codegen.ts` patterns are missing, and add strict exported `parseBumpArgs(argv)`.
3. **`scripts/publish-packages.mjs`**: Strip `+build` metadata in `inferDistTag()`, add `isPrereleaseVersion()` and `assertDistTagSafeForVersion()` (with `--allow-prerelease-latest` opt-in), reuse shared `execNpm` in `readLocalNpmVersion()`, and enforce `assertPublishFilesReady()` (`README.md`, `LICENSE`, LF `#!/usr/bin/env node` on `dist/cli/bin.js`).
4. **`scripts/release-changelog.mjs`**: Enforce real `YYYY-MM-DD` calendar date validation and add optional `--manual` mode (keeping default `Automated Release` for `.github/workflows/release.yml`).
5. **Repo hygiene & docs parity**: Add `.npmrc` to `.gitignore`, add `packages/valdevra/dist/cli/bin.js text eol=lf` to `.gitattributes`, update stale publishing copy in `README.md`, `CONTRIBUTING.md`, and `CHANGELOG.md`, and expand `scripts/workflows.test.mjs` from `9` to `12` tests.

## Verification

- Live registry checks confirmed `npm ping` succeeded and `npm view valdevra` returned `E404 Not Found` (unscoped name currently available; re-verify immediately before publishing).
- Full `npm run release:dry-run`, `bun audit` (`0` vulnerabilities across `265` packages), `npm run check:declarations`, `node scripts/publish-packages.mjs --dry-run`, `npm run workflows:check` (`12/12`), `npm run docs:check` (`442` MD docs, `213` links, `161` shell commands, `26` TS examples, `0` errors), and production server smoke passed.
- Isolated `valdevra-1.1.2.tgz` tarball verified clean (`370` files, `0` forbidden or non-`.d.ts` `.ts` files, `0` absolute host paths in `.js.map` files, `3` harmless JSDoc mentions of `@valdevra/` in `.d.ts`), `37/37` exports + shared signal graph + CLI (`valdevra 1.1.2 (SDK 1.1.2)`, `doctor 15/15`, `info`, `init`) verified across Node `v22.24.0` and Bun `1.4.5`.
- Zero `@valdevra/core` browser ESM bundle impact (`453,186 B` min / `153,595 B` gzip -9 <= `153,600 B`). External GitHub push, GitHub Release creation, and first live npm publish remain manual maintainer actions.
