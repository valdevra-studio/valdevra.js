# Publishing `valdevra` to npm and GitHub

This guide covers every way to release and publish **ONE unified public npm package — `valdevra`** — from the **`valdevra`** GitHub organization (`https://github.com/valdevra/valdevra.js`) to the public npm registry:

- **Manual GitHub publishing** (first-time repository push, release commits, annotated SemVer tags, and GitHub Releases via `gh` CLI or the Web UI)
- **Manual npm publishing** (interactive maintainer publish with 2FA, tarball inspection, stable vs prerelease dist-tags, post-publish verification, and recovery)
- **Automated publishing via GitHub Actions + npm Trusted Publishing (OIDC)** with SLSA build provenance and **zero long-lived `NPM_TOKEN` secrets**

## 1. Unified Public Package & Private Internal Workspaces

Valdevra.js keeps its modular internal workspace architecture while consolidating the public API into a single installable package:

- **Public package (published)**: **`valdevra`** (`packages/valdevra`, current version `1.1.2`)
  - `"license": "MIT"`
  - `"publishConfig": { "access": "public" }`
  - `"repository": { "type": "git", "url": "git+https://github.com/valdevra/valdevra.js.git", "directory": "packages/valdevra" }`
  - `"homepage": "https://github.com/valdevra/valdevra.js#readme"`
  - `"bugs": { "url": "https://github.com/valdevra/valdevra.js/issues" }`
  - `"engines": { "node": ">=20.11.0" }` (root development repo requires `^20.19.0 || >=22.12.0` for Vite 8)
  - `"main": "./dist/index.js"`, `"types": "./dist/index.d.ts"`, `"bin": { "valdevra": "dist/cli/bin.js" }`
  - `"files": ["dist", "README.md", "LICENSE"]`
  - `0` external runtime dependencies (`express`, `react`, `react-dom`, `ws` are optional `peerDependencies`)
  - `0` `@valdevra/*` runtime or peer dependencies
  - `37` package exports (`.` / `./core` / `./types`, `21` core subpaths, `7` AI subpaths, `./react`, `./react/server`, `./server`, `./server/adapters`, `./cli`, `./package.json`)
  - Shared reactive runtime: portable browser/edge/node entries compile in a single `esbuild` splitting pass so root `.`, `./core`, `./signals`, `./ai/*`, and `./react` share one signal graph and DI container with zero `node:*`, `express`, `ws`, or `react-dom/server` leaks.
- **Internal workspaces (NOT published — `"private": true`)**:
  - `packages/types`, `packages/core`, `packages/ai-core`, `packages/ai-models`, `packages/ai-agents`, `packages/ai-memory`, `packages/ai-protocols`, `packages/ai-evals`, `packages/react`, `packages/server`, `packages/cli`
  - `scripts/publish-packages.mjs` fails closed if any of these 11 internal workspaces loses `"private": true`.

## 2. Choose Your Publishing Method

| Scenario | Recommended Method | Auth Required | Provenance |
| --- | --- | --- | --- |
| First-ever push of exported source to GitHub | Manual GitHub push (Section 4A) | GitHub SSH key or HTTPS PAT | N/A |
| First-ever publish of `valdevra` to npm (bootstrap) | Manual npm publish (Section 5) | `npm login` + 2FA | None (local) |
| Emergency/offline release or manual tag/release | Manual GitHub Release + Manual npm publish (Sections 4–5) | GitHub auth + `npm login` + 2FA | None (local) |
| Routine production releases after bootstrap | GitHub Actions `release.yml` + `publish.yml` (Section 6) | OIDC Trusted Publisher (no static token) | SLSA attestation (`--provenance`) |

## 3. Pre-Publish Checklist

Complete these checks before **any** manual or automated release:

1. **Tooling installed**: Node.js `^20.19.0 || >=22.12.0` (Node 22 LTS recommended), `npm`, and optionally `bun` (for lockfile sync and `bun audit`) and GitHub CLI (`gh`).
2. **Account & 2FA**: Enable 2FA on both your GitHub account and your npm maintainer account (prefer security keys/WebAuthn or TOTP).
3. **Confirm unscoped npm name ownership**: Verify `valdevra` is either unregistered (available for first publish) or owned by your npm account/org.
4. **Confirm repository URL matches your GitHub target**: `package.json` and `packages/valdevra/package.json` currently point to `git+https://github.com/valdevra/valdevra.js.git` (`scripts/publish-packages.mjs` enforces this exact URL). If you push to a fork or different org, update `EXPECTED_REPOSITORY_URL` in `scripts/publish-packages.mjs`, the root/package manifests, and the Trusted Publisher settings together so everything stays consistent.
5. **Confirm internal workspaces stay private**: Do not remove `"private": true` from any of the 11 internal `packages/*` workspaces — only `valdevra` is published.
6. **Check for clean working tree and no leaked secrets**: `.gitignore` already excludes `.env*` (keeping `.env.example`), `.npmrc`, `*.tgz`, `dist/`, `packages/*/dist/`, and `.valdevra/`. Confirm no private keys or local secrets are staged before running `git commit`.

## 4. Manual Publishing to GitHub (Source Push, Tags & Releases)

### 4A. First-Time Push of the Workspace to GitHub

If your local workspace does not have git history yet (for example, an exported project archive):

1. Create an empty repository named **`valdevra.js`** under the **`valdevra`** GitHub organization (`https://github.com/valdevra/valdevra.js`). Leave README, `.gitignore`, and License unchecked so the initial push has no merge conflict.
2. Initialize git, verify no secrets or build artifacts are staged, and push `main`:

```bash
git init -b main
git status
git add .
git commit -m "chore: initial Valdevra.js framework import"
git remote add origin https://github.com/valdevra/valdevra.js.git
git push -u origin main
```

If you use SSH instead of HTTPS:

```bash
git remote set-url origin git@github.com:valdevra/valdevra.js.git
git push -u origin main
```

> **HTTPS authentication note:** GitHub no longer accepts account passwords for `git push`. Use an SSH key or a short-lived **fine-grained Personal Access Token (PAT)** scoped only to `valdevra/valdevra.js` with `Contents: Read and write` (or authenticate with `gh auth login`).

### 4B. Prepare a Release Commit Locally

Run these commands from the repository root on an up-to-date `main` branch:

```bash
git checkout main
git pull --ff-only origin main

# 1. Bump version across all 12 workspace manifests, runtime.ts, and codegen.ts
#    Use one of: patch | minor | major | <explicit-semver> (optional --pre <tag>)
npm run version:packages -- patch
# Examples:
# npm run version:packages -- minor --pre next
# npm run version:packages -- 1.2.0

# 2. Sync Bun lockfile with the updated workspace versions (requires Bun; this repo commits bun.lock, not package-lock.json)
bun install --lockfile-only

# 3. Read the exact bumped version and prepend a manual release section to CHANGELOG.md
VERSION=$(node -p "require('./packages/valdevra/package.json').version")
node scripts/release-changelog.mjs "${VERSION}" --manual

# 4. Run the full security, build, test, compatibility, tarball & docs gate
bun audit
npm run release:dry-run
```

Optionally edit the generated section at the top of `CHANGELOG.md` to add concise, human-readable release highlights before committing.

### 4C. Commit, Tag & Push the Release to GitHub

Stage the exact release files (matching `.github/workflows/release.yml`), create an annotated SemVer tag `v<version>`, and push both the commit and tag:

```bash
(
  set -eu
  VERSION=$(node -p "require('./packages/valdevra/package.json').version")
  TAG="v${VERSION}"

  # Confirm the tag does not already exist locally or on origin
  if git rev-parse -q --verify "refs/tags/${TAG}" >/dev/null; then
    echo "Tag ${TAG} already exists locally; refusing to overwrite."
    exit 1
  fi
  if [ -n "$(git ls-remote --tags origin "refs/tags/${TAG}")" ]; then
    echo "Tag ${TAG} already exists on origin; refusing to overwrite."
    exit 1
  fi

  git add CHANGELOG.md bun.lock packages/*/package.json src/valdevra/runtime.ts src/valdevra/codegen.ts
  git status --short
  git diff --staged --stat
  git commit -m "chore(release): ${TAG}"
  git tag -a "${TAG}" -m "Valdevra.js ${TAG}"
  # Optional preview before pushing: git push --dry-run origin main --follow-tags
  git push origin main --follow-tags
)
```

> Never force-push or move a tag that has already been published to npm. If a release commit had a mistake after tagging/publishing, cut a new patch version instead. Wrapping the block in `( set -eu; ... )` prevents `exit 1` from closing your interactive shell if a tag check fails (POSIX-safe across `sh`, `dash`, `bash`, and `zsh`).

### 4D. Create a GitHub Release Manually (CLI)

Authenticate once with `gh auth login`, then create the GitHub Release directly from your pushed tag:

```bash
VERSION=$(node -p "require('./packages/valdevra/package.json').version")
TAG="v${VERSION}"

# Stable release (auto-generated notes from merged commits/PRs)
gh release create "${TAG}" --title "${TAG}" --generate-notes

# Prerelease (e.g. 1.2.0-next.0, 1.2.0-alpha.0, 1.2.0-rc.0)
gh release create "${TAG}" --title "${TAG}" --generate-notes --prerelease
```

To optionally attach the exact `valdevra-<version>.tgz` tarball (and SHA-256 checksum) as downloadable GitHub Release assets:

```bash
(
  set -eu
  npm run build:packages
  VERSION=$(node -p "require('./packages/valdevra/package.json').version")
  TMP_DIR=$(mktemp -d)
  trap 'rm -rf "${TMP_DIR}"' EXIT
  TARBALL=$(npm pack ./packages/valdevra --pack-destination "${TMP_DIR}" --silent | tail -n 1)
  # On macOS, replace sha256sum with: shasum -a 256
  sha256sum "${TMP_DIR}/${TARBALL}" > "${TMP_DIR}/${TARBALL}.sha256"
  gh release upload "v${VERSION}" "${TMP_DIR}/${TARBALL}" "${TMP_DIR}/${TARBALL}.sha256"
)
```

### 4E. Create a GitHub Release Manually (Web UI)

1. Open **`https://github.com/valdevra/valdevra.js/releases`**.
2. Click **Draft a new release**.
3. Click **Choose a tag** and select the pushed tag **`v<version>`** (for example `v1.1.2`).
4. Set **Release title** to **`v<version>`**.
5. Click **Generate release notes** (or paste your curated `CHANGELOG.md` notes).
6. For prerelease versions (`-next.*`, `-alpha.*`, `-beta.*`, `-rc.*`), check **Set as a pre-release**; leave **Set as the latest release** unchecked for prereleases.
7. Optionally drag and drop `valdevra-<version>.tgz` and its `valdevra-<version>.tgz.sha256` checksum (generated with `npm pack ./packages/valdevra` and `sha256sum`, or `shasum -a 256` on macOS) into the binaries area.
8. Click **Publish release**.

> **Interaction with GitHub Actions:** Publishing a release manually in the GitHub UI (or with a user token via `gh release create`) **does** trigger `.github/workflows/publish.yml`'s `on: release: [published]` event if Trusted Publishing is already configured. If you are publishing manually to npm as well, do **not** configure both to race on the same version (npm rejects duplicate versions safely, though the redundant CI publish job will fail).

### 4F. Recommended One-Time GitHub Repository Settings

1. **Settings -> Branches -> Branch protection rules** for `main`: require pull requests or status checks from CI, block force-pushes, and block deletions.
2. **Settings -> Environments**: create an environment named **`npm-publish`**. Restrict deployment branches to **`main`** and optionally enable **Required reviewers**.
3. **Settings -> Code security**: enable **Dependabot alerts** and **Dependabot security updates** (`.github/dependabot.yml` is already configured for weekly Bun and GitHub Actions updates).
4. **Do not** store a long-lived `NPM_TOKEN` in repository or environment secrets once OIDC Trusted Publishing is configured.

## 5. Manual Publishing to npm (`valdevra`)

Use this flow for the **one-time bootstrap publish** (required before attaching npm Trusted Publishing) or whenever you intentionally publish from a trusted maintainer machine instead of GitHub Actions.

### 5A. Check Account, 2FA & Package Name Ownership

```bash
# Confirm local runtime versions and npm registry reachability
node --version
npm --version
npm ping

# Confirm whether valdevra already exists on registry.npmjs.org (E404 exits 1 if unclaimed)
npm view valdevra name version dist-tags maintainers --json || true

# Sign in interactively (prompts for browser/2FA login)
npm login

# Verify the active npm account
npm whoami
```

If `npm view valdevra` returns `E404`, the unscoped name **`valdevra`** is unclaimed and ready for your first publish — always re-run this check right before publishing. If it returns an existing package, confirm your `npm whoami` user is listed under `maintainers` with publish permissions.

### 5B. Build, Verify & Inspect the Exact Tarball

Never run `npm publish` from the repository root (the root manifest has `"private": true`). Always verify and publish through `scripts/publish-packages.mjs`, which enforces all 11 private internal workspace guards, zero runtime deps, zero `workspace:` leaks, and exact `valdevra` manifest invariants:

```bash
# 1. Run full release gate AND publish dry-run in one pass (do not run release:dry-run twice;
#    publish:dry-run executes npm run release:dry-run && node scripts/publish-packages.mjs --dry-run)
npm run publish:dry-run

# Or, if you already ran npm run release:dry-run in Section 4B, only simulate the publish step:
# node scripts/publish-packages.mjs --dry-run

# 2. Inspect exact files included in packages/valdevra tarball (no secrets/sources)
npm pack ./packages/valdevra --dry-run
```

If you want to inspect the packed archive contents locally before publishing (note that `npm pack ./packages/valdevra` automatically runs `prepack` -> `npm run build` first):

```bash
(
  set -eu
  TMP_DIR=$(mktemp -d)
  trap 'rm -rf "${TMP_DIR}"' EXIT
  TARBALL=$(npm pack ./packages/valdevra --pack-destination "${TMP_DIR}" --silent | tail -n 1)
  if tar -tzf "${TMP_DIR}/${TARBALL}" | grep -E '(\.env|\.npmrc|\.git|node_modules|\.test\.|\.tgz$)'; then
    echo "ERROR: forbidden files found"
    exit 1
  fi
  echo "OK: no forbidden files"
  STRAY_TS=$(tar -tzf "${TMP_DIR}/${TARBALL}" | awk '/\.ts$/ && !/\.d\.ts$/' | head -n 20)
  if [ -n "${STRAY_TS}" ]; then
    echo "ERROR: non-declaration .ts files found:"
    echo "${STRAY_TS}"
    exit 1
  fi
  echo "OK: no non-declaration .ts files"
  tar -tzf "${TMP_DIR}/${TARBALL}" | grep -E '^package/[^/]+$'
  tar -tvzf "${TMP_DIR}/${TARBALL}" | grep 'package/dist/cli/bin.js'
  # On macOS, replace sha256sum with: shasum -a 256
  sha256sum "${TMP_DIR}/${TARBALL}"
  ls -lh "${TMP_DIR}/${TARBALL}"
)
```

Confirm the archive includes `package/package.json`, `package/README.md`, `package/LICENSE`, executable `package/dist/cli/bin.js` (`-rwxr-xr-x`), and compiled `package/dist/**` (`.js`, `.js.map`, and `.d.ts` only — `0` non-declaration `.ts` sources, `0` `.env`/`.npmrc`/test files).

### 5C. Publish `valdevra` to npm

Run the publish script from the repository root (**without** `--trusted`, because `--trusted` is strictly for GitHub Actions OIDC, requires `npm >= 11.5.1`, and rejects local runs when `NODE_AUTH_TOKEN` or `NPM_TOKEN` is set; manual interactive publish works on npm `10.x` and `11.x`):

```bash
# Stable release (auto-infers --tag latest)
node scripts/publish-packages.mjs

# Explicit dist-tag (recommended for prereleases such as 1.2.0-next.0 or 1.2.0-rc.0)
node scripts/publish-packages.mjs --tag next
node scripts/publish-packages.mjs --tag beta
node scripts/publish-packages.mjs --tag rc
```

How `scripts/publish-packages.mjs` chooses and protects the dist-tag:
- Default (`auto` or no `--tag`): uses **`latest`** for stable SemVer (`1.2.0` or `1.2.0+build.1`), or the first prerelease identifier with build metadata stripped (e.g. `1.2.0-next.0` -> **`next`**, `1.2.0-next+build.1` -> **`next`**, `1.2.0-rc.0` -> **`rc`**).
- Explicit `--tag <tag>` (or `--tag=<tag>`): validated against `/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/` before invoking `npm publish --access public --tag <tag>`.
- **Prerelease safety guard**: refuses to publish a prerelease version (`1.2.0-next.0`, `1.2.0-rc.0`) to `latest` unless you intentionally pass `--allow-prerelease-latest`.
- **Preflight checks**: fails closed if `README.md` or `LICENSE` is missing/empty, if `dist/cli/bin.js` is missing/empty (run `npm run build:packages` first), or if `dist/cli/bin.js` does not start with `#!/usr/bin/env node` with LF line endings.

When prompted for 2FA (`EOTP` / browser passkey), approve the prompt interactively in your terminal/browser — avoid passing one-time codes as CLI arguments where they may be saved in shell history.

> **If you must use an access token instead of interactive `npm login`:** Generate a **granular access token** on `npmjs.com` scoped exclusively to the **`valdevra`** package with **Read and write** permission, 2FA required where supported, and a short expiration (e.g. 1–7 days). Pass it only via `NODE_AUTH_TOKEN` for a single manual publish command (without `--trusted`, which rejects static token env vars) — **never** write it to `.npmrc` inside the repo or commit it — and **revoke it immediately** after publishing or after enabling Trusted Publishing.

### 5D. Verify the Published Package Immediately

After `npm publish` succeeds (allow a few seconds for npm CDN propagation):

```bash
VERSION=$(node -p "require('./packages/valdevra/package.json').version")

# 1. Confirm registry metadata, dist-tags, integrity, and publish timestamp
npm view "valdevra@${VERSION}" name version dist-tags main types bin dist.integrity --json
npm view valdevra time --json

# 2. Smoke-test a clean isolated install and CLI execution (prints: valdevra 1.1.2 (SDK 1.1.2))
(
  set -eu
  TMP_DIR=$(mktemp -d)
  trap 'rm -rf "${TMP_DIR}"' EXIT
  printf '{"private":true}\n' > "${TMP_DIR}/package.json"
  npm --prefix "${TMP_DIR}" install --no-audit --no-fund "valdevra@${VERSION}"
  "${TMP_DIR}/node_modules/.bin/valdevra" --version
  # Verify npm registry signatures (and SLSA provenance when published via GitHub Actions OIDC):
  npm --prefix "${TMP_DIR}" audit signatures
)
```

Confirm users can install the exact published version (`npm install valdevra`), optional peers (`express`, `react`, `react-dom`, `ws`) remain optional, and the `valdevra` CLI binary runs cleanly.

### 5E. npm Maintenance, Dist-Tags & Recovery

npm versions are **immutable** once published — you cannot overwrite an existing version number.

```bash
# Promote a verified prerelease version to the 'latest' dist-tag
npm dist-tag add valdevra@1.2.0-rc.0 latest

# Move 'latest' back to a previous safe version if a regression ships
npm dist-tag add valdevra@1.1.2 latest

# Warn users about a broken version (always publish a fixed patch version too)
npm deprecate "valdevra@1.2.0" "Known issue in 1.2.0; upgrade to valdevra@1.2.1 or later."

# List all current dist-tags
npm dist-tag ls valdevra
```

- **Avoid `npm unpublish`**: npm only allows unpublishing within 72 hours (and restricts unpublishing depended-upon packages), and an unpublished version number can never be reused. Prefer publishing a patched version and using `npm deprecate` or rolling back `dist-tag latest`.
- **Token cleanup**: If you created any temporary granular token during bootstrap or manual recovery, revoke it on `npmjs.com -> Access Tokens` right after completing the publish.

## 6. Automated Publishing (GitHub Actions + npm Trusted Publishing OIDC)

After the repository is pushed (Section 4A) and **`valdevra` has been published once manually** (Section 5), switch to automated, tokenless publishing.

### 6A. Register npm Trusted Publisher (One Time Only)

Open **`valdevra` -> Package Settings -> Trusted Publisher -> GitHub Actions** on `npmjs.com` and enter the exact values below:

| Field | Exact Value |
| --- | --- |
| **Organization or user** | `valdevra` |
| **Repository** | `valdevra.js` |
| **Workflow filename** | `publish.yml` |
| **Environment name** | `npm-publish` |

Once registered, ensure there is **no** `NPM_TOKEN` or `NODE_AUTH_TOKEN` secret stored in GitHub Actions.

### 6B. `.github/workflows/release.yml` (Prepare GitHub Release)

Triggered via **Actions -> Prepare GitHub Release -> Run workflow** on `main`:

- Inputs: `bump` (`patch`, `minor`, `major`, or explicit SemVer like `1.2.0`), optional `prerelease_tag` (e.g. `next`, `alpha`, `rc`), and `dry_run` (defaults to `true`).
- Runs `bun audit`, bumps all 12 workspace manifests and SDK constants (`scripts/bump-version.mjs`), syncs `bun.lock` (`bun install --lockfile-only`), prepends a release section to `CHANGELOG.md` (`scripts/release-changelog.mjs`), runs `npm run release:dry-run`, and dry-runs `node scripts/publish-packages.mjs --dry-run --tag auto`.
- When `dry_run: false`: commits `chore(release): v<version>`, creates annotated tag `v<version>`, pushes to `main` with `--follow-tags`, and creates the GitHub Release via `gh release create --generate-notes` (marking `--prerelease` automatically for prerelease SemVer tags after stripping `+build` metadata, matching `scripts/publish-packages.mjs`).
- Uses `permissions: { contents: write }` on the release job only (no `id-token: write`, no `NPM_TOKEN`).

### 6C. `.github/workflows/publish.yml` (Publish `valdevra` to npm)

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
     - Installed npm version is `>= 11.5.1` (strict numeric core parsing with `+build`/`-pre` stripped).
     - All 11 internal workspaces still declare `"private": true` and plain-object manifests.
     - `valdevra` declares valid SemVer, unscoped name, `main`/`types`/`bin`/`files`/`exports['./package.json']` contract, plain-object dependency maps, public access, `valdevra/valdevra.js` repository URL, `packages/valdevra` directory path, `0` external runtime dependencies, `0` `@valdevra/*` deps/peers, and `0` `workspace:` leaks.
     - `README.md`, `LICENSE`, and built `dist/cli/bin.js` (LF `#!/usr/bin/env node`) exist and are non-empty (fails closed if missing).
     - Automatically passes `--provenance` so npm attaches SLSA build provenance attestations.
   - Confirms the published version and dist-tags with `npm view "valdevra@${VERSION}" name version dist-tags --json` (up to 3 attempts, 5s apart, to absorb brief registry CDN propagation lag while still failing closed on persistent errors).

## 7. Quick Command Reference

```bash
# Bump version across valdevra, internal workspaces & SDK constants
npm run version:packages -- patch
npm run version:packages -- minor --pre next
npm run version:packages -- 1.2.0

# Sync lockfile & update CHANGELOG.md (use --manual for local releases)
bun install --lockfile-only
node scripts/release-changelog.mjs 1.2.0 --manual

# Build packages & verify isolated tarball install
npm run build:packages
npm run pack:check

# Run full build, test, compatibility, tarball, docs, workflows & audit gate
npm run release:dry-run

# Dry-run npm publish for valdevra (does not upload)
npm run publish:dry-run

# Publish valdevra manually from a logged-in maintainer session
node scripts/publish-packages.mjs
node scripts/publish-packages.mjs --tag next

# Run workflow security & docs checks locally
npm run workflows:check
npm run docs:check
```

## 8. Security Notes

- `concurrency` groups (`prepare-release` and `publish-npm`) prevent concurrent release collisions.
- All workflow inputs (`bump`, `prerelease_tag`, `dist_tag`) are passed exclusively via environment variables — never interpolated directly into shell scripts.
- `dist_tag` is validated against `/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/` before invoking `npm publish`.
- Manual release and publish runs are restricted strictly to `refs/heads/main`.
- Automated checks in `scripts/workflows.test.mjs` enforce these invariants on every CI run (`npm run workflows:check`).

## 9. Troubleshooting

| Symptom | Likely Cause | Fix |
| --- | --- | --- |
| `403 Forbidden` / cannot publish `valdevra` | Unscoped name `valdevra` is owned by another npm user, or your account lacks publish permission | Run `npm whoami` and `npm view valdevra maintainers`. Confirm ownership or coordinate maintainer access before publishing. |
| `EOTP` or 2FA prompt during manual publish | npm requires 2FA verification for publishes | Complete the interactive browser/passkey or TOTP prompt (do not disable 2FA for manual interactive publishes). If automation or recovery requires a token, use a short-lived granular token scoped only to `valdevra` with 2FA required where supported, and revoke it immediately afterward. |
| `You cannot publish over the previously published versions` | That exact SemVer already exists on npm | Bump to a new version (`npm run version:packages -- patch`), rebuild, re-tag, and publish the new version. |
| `Refusing --trusted OIDC publish while NODE_AUTH_TOKEN or NPM_TOKEN is set` | Static token environment variable is present while using `--trusted` | Unset `NODE_AUTH_TOKEN` and `NPM_TOKEN` in CI, or omit `--trusted` when running an interactive manual local publish. |
| `npm Trusted Publishing requires npm >= 11.5.1` | Outdated npm CLI bundled with Node | Run `npm install -g npm@latest` (automated automatically in `.github/workflows/publish.yml`). |
| `Internal workspace "..." must set "private": true` | One of the 11 internal `packages/*` manifests lost `"private": true` | Restore `"private": true` in that workspace's `package.json`; only `packages/valdevra` is public. |
| `repository.url must equal ...` | `packages/valdevra/package.json` `repository.url` differs from `EXPECTED_REPOSITORY_URL` in `scripts/publish-packages.mjs` | Align `repository.url` across root/package manifests and `scripts/publish-packages.mjs` before publishing. |
| `Tag vX.Y.Z already exists` | Release tag was already created locally or on `origin` | Check `git tag -l` and `git ls-remote --tags origin`. Do not overwrite published tags; bump to a new SemVer instead. |
| `release.yml` succeeded, but `publish.yml` never started | GitHub blocks `GITHUB_TOKEN`-created releases from triggering other workflows | Run **Actions -> Publish valdevra to npm -> Run workflow** on `main` (with `dry_run: false`), or publish the release manually in the GitHub UI. |
| GitHub HTTPS push fails with password error | GitHub disabled password auth for Git over HTTPS | Use SSH (`git@github.com:valdevra/valdevra.js.git`), `gh auth login`, or a short-lived fine-grained PAT with `Contents: Read and write`. |
