# ADR-369: GitHub Actions CI, Node 20/22.12 Loader Resolution, Express 5 Wildcards, and Release Lockfile Sync

- **Status:** Accepted (`2026-12-28`)
- **Scope:** `.github/workflows/{ci,release,publish}.yml`, `src/valdevra/cli.ts`, `server.ts`, `scripts/workflows.test.mjs`, `packages/cli/src/cli.test.ts`, PRO Analytics snapshot metadata, status docs

## Context

Inspection of `https://github.com/valdevra/valdevra.js/actions` and Dependabot PR runs identified six concrete causes behind failing and warning checks across `main` and pull requests:

1. **Out-of-sync remote `bun.lock` (`STEP 5: Install dependencies` on `main` and PRs `#1`/`#2`):** The published GitHub `bun.lock` omitted the `packages/valdevra` (`valdevra@1.1.2`) workspace entry already present locally, causing `bun install --frozen-lockfile` to fail immediately.
2. **Temp-directory `tsx` loader / `tsc` lookup failure on Node `20.19.0`, `20.x`, and `22.12.0` (`STEP 9: Workspace package suites` on PRs `#3`, `#4`, `#6`, `#8`, `#9`):** `src/valdevra/cli.ts` only walked ancestors of `targetDir` via `findAncestorFile()`. When `packages/cli/src/cli.test.ts` runs `valdevra test` on a scaffolded project inside `os.tmpdir()`, Node `22.x` (`>= 22.18.0`) passed via native type stripping while Node `20.x` and `22.12.0` lacked `node_modules/tsx/dist/loader.mjs` and fell back to plain `node --test`, failing on `.ts` tests.
3. **Express 5 wildcard route incompatibility (`PR #6` production server smoke):** `server.ts` used `app.all('/assets/*', ...)`, `app.all('/api/*', ...)`, and `app.get('*', ...)`, which throw in Express 5 (`path-to-regexp` v8).
4. **Deprecated Node.js 20 GitHub Actions (`actions/checkout@v4`, `actions/setup-node@v4`):** GitHub runner annotations warned that both actions target Node.js 20 and are forced onto Node.js 24.
5. **Release workflow lockfile drift (`.github/workflows/release.yml`):** After running `scripts/bump-version.mjs`, the release workflow committed workspace `package.json` updates without regenerating and staging `bun.lock`, which breaks subsequent `bun install --frozen-lockfile` runs.
6. **Stale package scope echo in `.github/workflows/release.yml`:** Line 108 still referenced `Publish @valdevra/valdevra to npm` instead of `Publish valdevra to npm`.

## Decision

1. **Multi-root runtime tool resolution & ESM `file://` loader URL (`src/valdevra/cli.ts`):**
   - Added `findRuntimeToolFile(targetDir, segments)` searching `targetDir`, `process.cwd()`, and `CLI_MODULE_DIR` (`path.dirname(fileURLToPath(import.meta.url))`) in order, and reused it across `test`, `typecheck`, `lint --typecheck`, `build`, and `dev`/`start`.
   - Added shared `nodeSupportsNativeTsStrip()` (`>= 22.18.0`, `>= 23.6.0`, or `>= 24.0.0`).
   - Passed `pathToFileURL(tsxLoader).href` to `--import` in `test`, `dev`, and `start` for strict cross-platform ESM loader compatibility.
2. **Express 4 & 5 compatible fallback routing (`server.ts`):**
   - Replaced `app.all('/assets/*', ...)`, `app.all('/api/*', ...)`, and `app.get('*', ...)` with `app.use('/assets', ...)`, `app.use('/api', ...)`, and a `GET`/`HEAD` `app.use(...)` SPA fallback.
3. **GitHub Actions v7 & release lockfile sync (`.github/workflows/{ci,release,publish}.yml`):**
   - Upgraded `actions/checkout@v4` -> `actions/checkout@v7` and `actions/setup-node@v4` -> `actions/setup-node@v7` across all three workflows.
   - Updated `release.yml` to run `bun install --lockfile-only` after `scripts/bump-version.mjs`, stage `bun.lock` in `git add`, and print `Publish valdevra to npm`.
4. **Regression tests:**
   - Tightened `scripts/workflows.test.mjs` to enforce `actions/checkout@v7`, `actions/setup-node@v7`, `bun install --lockfile-only`, `bun.lock` staging, and absence of stale `@valdevra/valdevra` text in `release.yml`.
   - Added an isolated `os.tmpdir()` `.tsx` dry-run assertion in `packages/cli/src/cli.test.ts` verifying `runner === 'node+tsx'` and `--import file://.../node_modules/tsx/dist/loader.mjs`.

## Consequences

- `bun install --frozen-lockfile` and `bun audit` pass locally against the updated `bun.lock` containing `packages/valdevra` (`valdevra@1.1.2`).
- `valdevra test`, `typecheck`, `lint --typecheck`, `build`, `dev`, and `start` reliably resolve `tsx` and `tsc` across Node `20.19.0`, `20.x`, `22.12.0`, and `22.x` even for isolated temp projects.
- `server.ts` production fallback routes work cleanly on both Express 4.x and Express 5.x without `path-to-regexp` v8 crashes.
- Live GitHub Actions runs still require pushing these local changes (including `bun.lock`) to `github.com/valdevra/valdevra.js`, closing/rebasing stale Dependabot PRs, and completing initial npm publish / Trusted Publishing registration (`gitAvailable: false`). Note: raw GitHub Actions log text required sign-in, so diagnosis combined step-level API status, runner annotations, live `bun.lock` comparison, and source inspection.
