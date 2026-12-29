# ADR-384: POSIX Shell Docs Guard, CLI Command Inventory Parity & Full Suite Verification

- **Status:** Accepted
- **Date:** 2026-12-29
- **Supersedes / Related:** Extends `ADR-383` (under **Master Engineering Directive V8.0**)

## Context

Following `ADR-383`'s discovery that `set -euo pipefail` in `docs/PUBLISHING.md` failed under `/bin/sh` (`dash`), we audited the remaining top-level documentation (`ARCHITECTURE.md`, `COMPATIBILITY.md`, `SECURITY.md`, `docs/GETTING_STARTED.md`, `docs/DEPENDENCIES.md`, `docs/CORE_SDK.md`, `docs/PERFORMANCE.md`, `packages/valdevra/README.md`) and `scripts/check-docs-shell.mjs`:

1. `scripts/check-docs-shell.mjs` did not flag non-POSIX `set -o pipefail` / `set -euo pipefail` directives inside fenced `sh`/`bash` blocks.
2. `ARCHITECTURE.md` and `COMPATIBILITY.md` listed incomplete `@valdevra/cli` command inventories (missing `init`, `info`, `format`, `upgrade`, `docs`, and in `COMPATIBILITY.md` also `start`, `typecheck`, `test`, `deploy`), and `COMPATIBILITY.md` omitted unified `valdevra` from the CJS `createRequire()` evidence line.
3. `npm run test:workspaces` and `npm run test:compatibility` had not been re-run since `ADR-382` / `ADR-383`.

## Decision

1. Add a POSIX-portability guard (`/\bset\s+(?:-[a-zA-Z]*o|-o)\s+pipefail\b/`) to `scripts/check-docs-shell.mjs` and cover both failing (`set -euo pipefail`) and passing (`set -eu`) cases in `scripts/check-docs.test.mjs`.
2. Synchronize `ARCHITECTURE.md` and `COMPATIBILITY.md` with the live `src/valdevra/cli.ts` command set and unified `valdevra` CJS interop verification.
3. Re-verify `npm run test:workspaces`, `npm run test:compatibility`, `npm run docs:check`, `npm run workflows:check`, root `npm test`, `npm run build && npm run test:production-server`, `compile_applet`, and `lint_applet`.
4. Synchronize `src/valdevra/analytics/snapshots.ts`, `src/valdevra/analytics/analytics.test.ts`, `scripts/test-production-server.mjs`, and `VALDEVRA-*.md` to **`ADR-384`** (`375` ADRs, `445` Markdown docs, `snap-0002-adr-384`).

## Consequences

- **Zero `@valdevra/core` browser bundle impact** (no framework runtime source files modified).
- Future non-POSIX `pipefail` regressions in documentation snippets are caught automatically by `npm run docs:check`.
- Top-level architecture and compatibility docs match the live CLI and unified `valdevra` package accurately.
- **Open external/manual gates remain honestly open:** `gitAvailable: false`, `pnpm`, hosted Ubuntu CI, live npm publish of `valdevra@1.1.2`, Dependabot activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests, and the `valdevra` vs `valdevra-studio` repository URL note.
