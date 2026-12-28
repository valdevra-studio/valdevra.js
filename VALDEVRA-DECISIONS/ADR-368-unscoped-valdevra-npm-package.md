# ADR-368: Unscoped `valdevra` npm Package (`npm install valdevra`)

- **Status:** Accepted & Verified (Local Workspace)
- **Date:** 2026-12-28
- **Release Target:** `1.1.2`
- **Repository:** `valdevra/valdevra.js` (`.git` metadata unavailable in workspace)

## Context

Users should be able to install Valdevra.js with the simple unscoped command:

```bash
npm install valdevra
```

Previously, the single unified public package in `packages/valdevra` was named `@valdevra/valdevra`. While it already bundled all 11 private internal workspaces with zero external runtime dependencies and zero `workspace:` leaks, consumers had to install and import `@valdevra/valdevra` instead of `valdevra`.

## Decision

1. **Rename the sole public package** (`packages/valdevra/package.json`) from `@valdevra/valdevra` to unscoped **`valdevra`** at version `1.1.2`, keeping:
   - `0` external runtime dependencies
   - `0` `@valdevra/*` runtime or peer dependencies
   - Optional peer dependencies: `react`, `react-dom`, `express`, `ws`
   - Executable CLI binary: `"bin": { "valdevra": "dist/cli/bin.js" }`
   - Public access: `"publishConfig": { "access": "public" }`
   - All **11 internal workspaces** (`types`, `core`, `ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals`, `react`, `server`, `cli`) `"private": true` at `1.1.2`.
2. **Add `"./package.json": "./package.json"`** to `packages/valdevra/package.json` `exports` (bringing the export map to **`37`** entries: `.`, `./core`, `./types`, 21 core subpaths, 7 AI subpaths, `./react`, `./react/server`, `./server`, `./server/adapters`, `./cli`, and `./package.json`) for clean ESM/CJS/bundler tooling resolution.
3. **Update workspace links, build, release, and publish pipelines**:
   - `tsconfig.json`, `scripts/link-workspaces.mjs`, `scripts/build-packages.mjs`, `scripts/bump-version.mjs`, `scripts/release-changelog.mjs`, `.github/workflows/publish.yml`.
   - `scripts/publish-packages.mjs` exports `EXPECTED_PUBLIC_PACKAGE_NAME = 'valdevra'` and strictly validates `name`, `main`, `types`, `bin.valdevra`, `exports['./package.json']`, `files` (`dist`, `README.md`, `LICENSE`), zero runtime deps, zero `@valdevra/*` deps/peers, and zero `workspace:` ranges.
4. **Update CLI, sandbox, deployers, UI views, tests, and docs**:
   - `src/valdevra/cli.ts`: `init` writes `dependencies.valdevra` and imports from `'valdevra'`; `detectMissingValdevraPackages()` and `checkValdevraUpgrade()` recognize both `'valdevra'` and legacy `'@valdevra/*'`; `info` and `VALDEVRA_DOCS_CATALOG` report `valdevra` / `npx valdevra`.
   - `src/valdevra/sandbox.ts`: presets import from `'valdevra'` / `'valdevra/*'`; `stripImportsForSandbox()` strips bare `'valdevra'`, `'valdevra/*'`, and legacy `'@valdevra/*'`.
   - `src/valdevra/deployers.ts`, `src/valdevra/analytics/registry.ts`, `src/components/{StudioView,ModulesView,ProWorkbenches,OverviewView,CliView}.tsx`, `README.md`, `packages/valdevra/README.md`, `docs/{GETTING_STARTED,PUBLISHING}.md`, `VALDEVRA-PACKAGE-MAP.md`, and internal workspace READMEs.
5. **Add real external `npm install` verification in `scripts/verify-pack.mjs`**:
   - Packs `valdevra-1.1.2.tgz` (`370` files, `2.4 MB` packed / `11.1 MB` unpacked).
   - Runs `npm install --no-audit --no-fund --ignore-scripts <tarball>` in a clean temporary directory outside the workspace with **zero** optional peers installed.
   - Verifies `node_modules/.bin/valdevra`, `valdevra --version`, `valdevra info`, `valdevra init . --target edge` (emits `dependencies.valdevra`), ESM subpath imports + shared signal graph, `valdevra/package.json`, and Node 22+ CJS `require('valdevra')`.
   - Broadens browser/node leak checks in `scripts/verify-pack.mjs` and `scripts/test-compatibility.mjs` to catch bare `valdevra` / `valdevra/*` externals in addition to `@valdevra/*`.

## Consequences & Honest External Gates

- `npm install valdevra` is fully prepared, packed, and verified locally in a clean external consumer project.
- **Not published live yet:** Live `npm publish` was intentionally NOT executed in this workspace. Before publishing, the maintainer must confirm availability or ownership of the unscoped `valdevra` package name on `registry.npmjs.org`, run the initial bootstrap publish (`npm login` + `node scripts/publish-packages.mjs`), and register GitHub Actions Trusted Publishing (`valdevra/valdevra.js`, `publish.yml`, environment `npm-publish`).
- Historical decision records `ADR-001` through `ADR-367` are intentionally preserved unchanged.
