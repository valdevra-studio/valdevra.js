# ADR-386: Release & Build Script Hardening (`npm-cli.mjs`, `build-packages.mjs`, `verify-pack.mjs`)

- **Status:** Accepted & Verified (`2026-12-29`)
- **Directive:** Master Engineering Directive V8.0 (Lightweight, Independent, Compatible, Professional, Performance, Secure, Fast, Stability)
- **Scope:** `scripts/npm-cli.mjs`, `scripts/build-packages.mjs`, `scripts/verify-pack.mjs`, `scripts/workflows.test.mjs`, and synchronized analytics/status docs

## Context

Following the documentation and CI/release parity fixes in `ADR-383`–`ADR-385`, a focused audit of the release/build helper scripts identified three concrete cross-platform portability and fail-closed hygiene defects:

1. **`scripts/npm-cli.mjs` trusted any `process.env.npm_execpath` binary.** When invoked through `bun run`, `yarn`, or `pnpm`, `npm_execpath` points to Bun/Yarn/pnpm instead of `npm`, causing `execNpm()` to pass `npm` flags (`publish`, `pack`, `--version`) to the wrong runner and risking incorrect input to `isNpmVersionTrustedReady()`.
2. **`scripts/build-packages.mjs` had three gaps:** it silently skipped copying root `LICENSE` if missing, invoked `node_modules/.bin/tsc` directly (a Windows `.cmd` shim hazard under `execFileSync` without `shell: true`), and did not guarantee `.tmp-dts` cleanup in a `finally` block if compilation or copying failed.
3. **`scripts/verify-pack.mjs` had two matching gaps:** it invoked `node_modules/.bin/tsc` and `node_modules/.bin/tsx` directly instead of `process.execPath` with the JS compiler/CLI entrypoints, and it did not wrap `.tmp-pack` cleanup in a `finally` block when an assertion failed.

## Decision

1. **Validate `npm_execpath` basename in `scripts/npm-cli.mjs`:** Only honor `env.npm_execpath` when its basename matches `/^npm(?:-cli)?\.(?:c?js|mjs)$/i` and the file exists; otherwise fall back to the bundled Windows `npm-cli.js` (or throw) on `win32`, or `'npm'` on POSIX. Export `resolveNpmCli()` for deterministic unit testing using platform-aware `path.win32`/`path.posix`.
2. **Harden `scripts/build-packages.mjs`:** Fail closed if root `LICENSE` is missing, invoke `node_modules/typescript/bin/tsc` via `process.execPath` (matching `scripts/check-declarations.mjs`), and wrap `.tmp-dts` creation/removal in `try { ... } finally`.
3. **Harden `scripts/verify-pack.mjs`:** Invoke `node_modules/typescript/bin/tsc` and `node_modules/tsx/dist/cli.mjs` via `process.execPath` with explicit missing-entrypoint checks, and wrap `.tmp-pack` lifecycle in `try { ... } finally`.
4. **Add regression coverage in `scripts/workflows.test.mjs`:** Test `resolveNpmCli()` for valid npm scripts (`npm-cli.js`, `npm.mjs`, Windows paths), rejected non-npm runners (`bun`, `yarn.js`, `pnpm.cjs`, lookalike names), missing paths, and Windows bundled fallback/failure (`12` → `13` workflow tests).

## Consequences

- Running release, pack, and publish scripts via `bun run`, `yarn`, or `pnpm` can no longer masquerade as `npm` inside `execNpm()`.
- Windows developers/runners avoid `.bin/tsc` and `.bin/tsx` shim failures under `execFileSync`.
- Failed package builds and pack checks no longer leak `.tmp-dts/` or `.tmp-pack/` directories on disk.
- Zero impact on `@valdevra/core` browser bundle weight or public package API surface.
- External gates remain unchanged and truthfully reported (`gitAvailable: false`, `pnpm`, hosted Ubuntu CI, live npm publish, Dependabot alert activation, live provider keys, manual assistive-tech/cross-browser sweeps, external soak tests).
