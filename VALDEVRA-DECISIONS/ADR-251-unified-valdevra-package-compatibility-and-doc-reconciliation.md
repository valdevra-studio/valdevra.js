# ADR-251: Unified `@valdevra/valdevra` Package Compatibility, Test Expansion & Analytics Reconciliation

- **Status:** Accepted
- **Date:** 2026-12-26
- **Context:**
  - The repository migrated its npm distribution model to a single public unified package **`@valdevra/valdevra`** (`packages/valdevra/`, `36` subpath exports, `valdevra` CLI bin, `"publishConfig": { "access": "public" }`, `"dependencies": {}`) while marking all `11` internal workspaces (`types`, `core`, `ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals`, `react`, `server`, `cli`) `"private": true`, removing unused root `dotenv`, adding `.github/workflows/release.yml` + `docs/PUBLISHING.md` + `scripts/release-changelog.mjs`, and standardizing repository metadata on `valdevra/valdevra.js`.
  - Auditing the workspace surfaced several drift points after that migration:
    1. `scripts/test-compatibility.mjs` checked browser ESM isolation and minified/gzip budgets for the `11` internal workspaces, but did not cover `@valdevra/valdevra` portable entrypoints (`index`, `view`, `ui`, `ai`, `react`) or guard against external `@valdevra/*` leaks.
    2. `packages/valdevra/src/valdevra.test.ts` had only `2` smoke tests without checking all remaining portable core subpaths or validating `package.json` exports, peer ranges, zero dependencies, and CLI binary shebang.
    3. `src/components/OverviewView.tsx` (`11 Packages`), `src/valdevra/cli.ts`, `src/valdevra/analytics/registry.ts`, `VALDEVRA-PACKAGE-MAP.md`, `VALDEVRA-DEPENDENCY-POLICY.md`, `VALDEVRA-FRAMEWORK-MASTER-SPECIFICATION.md`, `VALDEVRA-IMPLEMENTATION-QUALITY-GATES.md`, `VALDEVRA-IMPLEMENTATION-ROADMAP.md`, `VALDEVRA-STABILITY.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `README.md`, `COMPATIBILITY.md`, and `docs/CAPABILITY_AUDIT.md` still described `11` publishable packages or omitted `@valdevra/valdevra`.
    4. `src/valdevra/analytics/snapshots.ts` carried lagging verification counts (`rootTestsCount: 68`, `workspaceTestsCount: 413`, `workflowTestsPassed: 6`) vs. the live workspace (`71` root, `417` workspace after adding 2 unified-package tests, `9` workflow tests).

- **Decision:**
  1. **Unified Package Compatibility Gate (`scripts/test-compatibility.mjs`):** Add browser ESM isolation, minified/gzip budget checks, zero `node:*` checks, and zero `@valdevra/*` external-import checks for `@valdevra/valdevra`, `@valdevra/valdevra/view`, `@valdevra/valdevra/ui`, `@valdevra/valdevra/ai`, and `@valdevra/valdevra/react`.
  2. **Unified Package Contract Tests (`packages/valdevra/src/valdevra.test.ts`):** Add cohesive runtime verification across all portable core subpaths (`adapters`, `store`, `telemetry`, `governance`, `runtime`, `di`, `view`, `form`, `compiler`, `styles`, `i18n`, `seo`, `security`, `testing`, `config`, `router`, `data`) and manifest/export/shebang integrity checks against `package.json` and `dist/`.
  3. **Honest UI, CLI & Docs Reconciliation:** Update `OverviewView.tsx` (`1 Unified Package` · `11 internal workspaces · 0 runtime deps`) and its SSR assertion in `packages/react/src/react.test.tsx`, `cli.ts`, `registry.ts`, and authoritative docs to document `1` public package (`@valdevra/valdevra`) + `11` private internal workspaces (`12` total) on `valdevra/valdevra.js`.
  4. **Analytics Snapshot Sync (`snapshots.ts`, `analytics.test.ts`, `scripts/test-production-server.mjs`):** Bump `latestAdr` to `ADR-251` (`adrCount: 242`, `snap-0002-adr-251`) and record measured local counts (`71` root, `417` workspace, `53` compatibility, `7` docs, `9` workflow tests). Keep `hostedCiVerified: false`, `npmPublished: false`, and missing `.git` metadata explicit.

- **Consequences:**
  - All `12` workspace packages remain at `1.1.2` with zero external runtime dependencies and enforced browser/tarball isolation.
  - External/manual gates (`PRO-4`: Dependabot alert activation, manual screen-reader/cross-browser sweeps, multi-hour APM soak tests, hosted Ubuntu CI, npm publish via Trusted Publishing OIDC, and live AI/integration provider credentials) remain open and honestly reported.
