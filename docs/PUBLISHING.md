# Publishing `valdevra` to npm via GitHub Actions Trusted Publishing

This guide documents how to release and publish **ONE unified public npm package — `valdevra`** — from the **`valdevra`** GitHub organization (`https://github.com/valdevra/valdevra.js`) to the public npm registry using **GitHub Actions**, **GitHub Releases**, and **npm Trusted Publishing (OIDC)** with SLSA build provenance and **zero long-lived `NPM_TOKEN` secrets**.

## 1. Unified Public Package & Private Internal Workspaces

Valdevra.js preserves its modular internal workspace architecture while consolidating the public API into a single installable package:

- **Public package (published)**: **`valdevra`** (`packages/valdevra`)
  - `"publishConfig": { "access": "public" }`
  - `"repository": { "type": "git", "url": "git+https://github.com/valdevra/valdevra.js.git", "directory": "packages/valdevra" }`
  - `"homepage": "https://github.com/valdevra/valdevra.js#readme"`
  - `"bugs": { "url": "https://github.com/valdevra/valdevra.js/issues" }`
  - `0` external runtime dependencies (`react`, `react-dom`, `express`, `ws` are optional `peerDependencies`)
  - `0` `@valdevra/*` runtime or peer dependencies
  - `37` package exports (`.` / `./core` / `./types`, `21` core subpaths, `7` AI subpaths, `./react`, `./react/server`, `./server`, `./server/adapters`, `./cli`, `./package.json`)
  - Binary: `valdevra` (`dist/cli/bin.js`)
  - Shared reactive runtime: all portable browser/edge/node entries are compiled in one `esbuild` splitting pass so root `.`, `./core`, `./signals`, `./ai/*`, and `./react` share one signal graph and DI container with zero `node:*`, `express`, `ws`, or `react-dom/server` leaks.
- **Internal workspaces (NOT published — `"private": true`)**:
  - `packages/types`, `packages/core`, `packages/ai-core`, `packages/ai-models`, `packages/ai-agents`, `packages/ai-memory`, `packages/ai-protocols`, `packages/ai-evals`, `packages/react`, `packages/server`, `packages/cli`
  - `scripts/publish-packages.mjs` fails closed if any of these 11 internal workspaces loses `"private": true`.

## 2. One-Time GitHub & npm Setup

### Step A — Create the GitHub Organization Repository & Environment

1. Push this workspace to **`https://github.com/valdevra/valdevra.js`** with default branch **`main`**.
2. In GitHub **Settings -> Environments**, create an environment named **`npm-publish`**.
   - Recommended: restrict deployment branches to **`main`** and optionally enable **Required reviewers**.
3. In GitHub **Settings -> Code security**, enable **Dependabot alerts** and **Dependabot security updates** (`.github/dependabot.yml` is already configured for weekly Bun and GitHub Actions updates).
4. **Do not** add an `NPM_TOKEN` repository or environment secret — OIDC Trusted Publishing replaces static tokens.

### Step B — Bootstrap First Publish of `valdevra` (One Time Only)

npm requires a package to exist on `registry.npmjs.org` once before Trusted Publishing can be attached on its package settings page. Confirm the unscoped **`valdevra`** package name is available (or already owned by your maintainer account), then perform the initial publish once with an interactive maintainer session (`npm login` with 2FA):

```bash
npm run release:dry-run
npm run publish:dry-run
node scripts/publish-packages.mjs
```

### Step C — Register npm Trusted Publisher (Single Package)

Open **`valdevra` -> Package Settings -> Trusted Publisher -> GitHub Actions** on `npmjs.com` and enter the exact values below:

| Field | Exact Value |
| --- | --- |
| **Organization or user** | `valdevra` |
| **Repository** | `valdevra.js` |
| **Workflow filename** | `publish.yml` |
| **Environment name** | `npm-publish` |

Once registered, revoke any temporary local publish tokens if used during bootstrap.

## 3. Automated Workflows

### A. `.github/workflows/release.yml` (Prepare GitHub Release)

Triggered via **Actions -> Prepare GitHub Release -> Run workflow** on `main`:

- Inputs: `bump` (`patch`, `minor`, `major`, or explicit SemVer like `1.2.0`), optional `prerelease_tag` (e.g. `next`, `alpha`, `rc`), and `dry_run` (defaults to `true`).
- Runs `bun audit`, bumps all workspace manifests and SDK constants (`scripts/bump-version.mjs`), prepends a release section to `CHANGELOG.md` (`scripts/release-changelog.mjs`), runs `npm run release:dry-run`, and dry-runs `scripts/publish-packages.mjs`.
- When `dry_run: false`: commits `chore(release): v<version>`, creates annotated tag `v<version>`, pushes to `main` with `--follow-tags`, and creates the GitHub Release via `gh release create --generate-notes` (marking `--prerelease` automatically for prerelease SemVer tags).
- Uses `permissions: { contents: write }` on the release job only (no `id-token: write`, no `NPM_TOKEN`).

### B. `.github/workflows/publish.yml` (Publish `valdevra` to npm)

> **Important GitHub anti-loop rule:** Creating a GitHub Release from `release.yml` using the default `GITHUB_TOKEN` does **not** automatically trigger `publish.yml`'s `on: release` event. Calling `publish.yml` via `workflow_call` would also change the top-level workflow filename to `release.yml`, breaking npm Trusted Publishing filename matching. Therefore, after `release.yml` creates the GitHub Release, trigger **`Publish valdevra to npm`** directly on `main` (with `dry_run: false`), or publish the GitHub Release manually in the GitHub UI.

1. **`verify` job** (`permissions: contents: read` only):
   - Installs dependencies deterministically (`bun install --frozen-lockfile` or `npm ci`).
   - Runs `bun audit`, `npm run release:dry-run`, and `node scripts/publish-packages.mjs --dry-run --tag "${DIST_TAG:-auto}"`.
2. **`publish` job** (`needs: verify`, `environment: npm-publish`, `permissions: { contents: read, id-token: write }`):
   - Omits `registry-url` token injection in `actions/setup-node` and contains zero `NODE_AUTH_TOKEN` / `NPM_TOKEN` references.
   - Upgrades the npm CLI to `npm@latest` and fails closed if the installed npm version is below **`11.5.1`** (required for OIDC Trusted Publishing).
   - Builds the unified package (`npm run build:packages`) and runs `node scripts/publish-packages.mjs --trusted --tag "${DIST_TAG:-auto}"`.
   - `scripts/publish-packages.mjs --trusted` verifies:
     - `NODE_AUTH_TOKEN` and `NPM_TOKEN` are unset.
     - Installed npm version is `>= 11.5.1`.
     - All 11 internal workspaces still declare `"private": true`.
     - `valdevra` matches the unscoped name, `main`/`types`/`bin`/`files`/`exports['./package.json']` contract, public access, `valdevra/valdevra.js` repository URL, `packages/valdevra` directory path, `0` external runtime dependencies, `0` `@valdevra/*` deps/peers, and `0` `workspace:` leaks.
     - Automatically passes `--provenance` so npm attaches SLSA build provenance attestations.
   - Confirms the published version and dist-tags with `npm view "valdevra@${VERSION}" name version dist-tags --json`.

## 4. Local Release Commands

```bash
# Bump version across valdevra, internal workspaces & SDK constants
npm run version:packages -- patch
npm run version:packages -- minor --pre next
npm run version:packages -- 1.2.0

# Run full build, test, compatibility, isolated tarball & audit gate
npm run release:dry-run

# Dry-run npm publish for valdevra
npm run publish:dry-run
```

## 5. Security Notes

- `concurrency` groups (`prepare-release` and `publish-npm`) prevent concurrent release collisions.
- All workflow inputs (`bump`, `prerelease_tag`, `dist_tag`) are passed exclusively via environment variables — never interpolated directly into shell scripts.
- `dist_tag` is validated against `/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/` before invoking `npm publish`.
- Manual release and publish runs are restricted strictly to `refs/heads/main`.
- Automated checks in `scripts/workflows.test.mjs` enforce these invariants on every CI run (`npm run workflows:check`).
