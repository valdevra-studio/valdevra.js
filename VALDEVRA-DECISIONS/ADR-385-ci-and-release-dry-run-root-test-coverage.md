# ADR-385: Include Root `npm test` in CI & `release:dry-run`

- **Status:** Accepted
- **Date:** 2026-12-29
- **Supersedes / Related:** Extends `ADR-384` (under **Master Engineering Directive V8.0**)

## Context

An audit of repository hygiene and automation (`.github/workflows/ci.yml`, `.github/dependabot.yml`, `.gitignore`, `.gitattributes`, `.editorconfig`, `.env.example`, `LICENSE` parity, `CODE_OF_CONDUCT.md`, and `package.json`) verified clean secrets hygiene and byte-identical `LICENSE` files, while uncovering one real verification gap:

- `npm run test:workspaces` runs `packages/*/src/*.test.ts(x)` and `npm run test:compatibility` runs `src/valdevra/valdevra.test.ts`.
- Neither `.github/workflows/ci.yml` nor `package.json`'s `release:dry-run` (used by both `release.yml` and `publish.yml`) executed root `npm test`, leaving `src/valdevra/aiServerRuntime.test.ts`, `src/valdevra/analytics/analytics.test.ts`, and `src/components/selectSheetLogic.test.ts` outside automated CI and release gates.

## Decision

1. Add a `Root test suite` (`run: npm test`) step to `.github/workflows/ci.yml` before `Workspace package suites`.
2. Add `npm test` to `release:dry-run` in `package.json` so local dry-runs, `release.yml`, and `publish.yml` all execute the full root test suite.
3. Add assertions in `scripts/workflows.test.mjs` preventing future removal of `npm test` from either `ci.yml` or `release:dry-run`.
4. Synchronize `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, `docs/CAPABILITY_AUDIT.md`, and `VALDEVRA-*.md` to **`ADR-385`** (`376` ADRs, `446` Markdown docs, `snap-0002-adr-385`).

## Consequences

- **Zero `@valdevra/core` browser bundle impact** (no framework runtime source files modified).
- CI and release dry-run gates now catch regressions in analytics snapshot consistency, AI server runtime helpers, and `SelectSheet` logic alongside workspace and compatibility suites.
- **Open external/manual gates remain honestly open:** `gitAvailable: false`, `pnpm`, hosted Ubuntu CI, live npm publish of `valdevra@1.1.2`, Dependabot activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra` vs `valdevra-studio` repository URL note.
