# ADR-252: Unified Workspace Link & Public `@valdevra/valdevra` CLI Onboarding Parity

- **Status:** Accepted
- **Date:** 2026-12-26
- **Context:**
  - After migrating npm distribution to the single public unified package **`@valdevra/valdevra`** (`11` private internal workspaces), a follow-up audit surfaced three concrete runtime/onboarding bugs:
    1. `scripts/link-workspaces.mjs` linked only the `11` private internal workspaces into `node_modules/@valdevra/*` and omitted `'valdevra'`, meaning plain Node.js ESM/CJS resolution of `@valdevra/valdevra` inside the monorepo did not match `tsconfig.json` paths.
    2. User-facing onboarding surfaces still instructed developers to install or invoke unpublished private packages: `src/components/OverviewView.tsx` hero copy bar (`npx @valdevra/cli create my-pro-app --target node`), `src/valdevra/cli.ts` `VALDEVRA_DOCS_CATALOG` (`cli` and `deploy` examples), and `docs/GETTING_STARTED.md` (`npm install @valdevra/core @valdevra/server` and `npx @valdevra/cli ...`).
    3. `packages/react/src/react.test.tsx` asserted the stale `npx @valdevra/cli` string on `OverviewView`.

- **Decision:**
  1. **Workspace Link Parity (`scripts/link-workspaces.mjs`):** Include `'valdevra'` in `packageNames` so `node_modules/@valdevra/valdevra` is symlinked alongside the `11` internal workspaces.
  2. **Public CLI & Onboarding Parity (`OverviewView.tsx`, `cli.ts`, `docs/GETTING_STARTED.md`, `react.test.tsx`):** Point user-facing install, import, and `npx` commands to the single published package **`@valdevra/valdevra`** (and its modular subpaths `./server`, `./testing`, `./view`, `./react`, `./ai/*`). Keep `initValdevraProject()` internal workspace assertions intact pending any future breaking scaffold migration.
  3. **Analytics & Status Sync:** Bump `latestAdr` to `ADR-252` (`adrCount: 243`, `snap-0002-adr-252`) in `snapshots.ts`, `analytics.test.ts`, `scripts/test-production-server.mjs`, `VALDEVRA-IMPLEMENTATION-STATUS.md`, `VALDEVRA-PRO-MATURITY-REPORT.md`, and `VALDEVRA-ANALYTICS.md`.

- **Consequences:**
  - `node_modules/@valdevra/valdevra` now resolves cleanly at runtime in Node.js across the monorepo.
  - Developers following the Overview quick-copy bar, CLI docs catalog, or Getting Started guide copy valid commands for the public `@valdevra/valdevra` package rather than private internal workspaces.
  - External/manual gates (`PRO-4`, `89.3%` PRO Production Readiness) remain unchanged and honestly reported.
