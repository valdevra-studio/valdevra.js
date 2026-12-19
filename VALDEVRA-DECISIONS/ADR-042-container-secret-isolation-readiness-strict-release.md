# ADR-042: Container Secret Isolation, Drain-Aware Deploy Probes & Strict Release Gates

- **Status**: Accepted (`IMPLEMENTED` / `TESTED` / `VERIFIED`)
- **Date**: 2026-12-19
- **Phase**: Phase 47
- **Applies to**: `src/valdevra/deployers.ts`, `src/valdevra/cli.ts`, `package.json`, `src/components/{CliView,ProWorkbenches}.tsx`, `packages/{server,cli,react}/src/*.test*`, `src/valdevra/valdevra.test.ts`

## Context
Three container-deployment, config-inspection, and release-gate hardening gaps remained after `ADR-041`:
1. **Container Build Context Secret Exposure & Drain Signals (`src/valdevra/deployers.ts`)**: `docker-node` `.dockerignore` omitted `.env`, `.env.*` (with `!.env.example`), `.valdevra`, `coverage`, and `.tmp-*`, allowing `COPY . .` to bake local secrets and scratch artifacts into image layers. Additionally, `fly-io` omitted `.dockerignore` altogether, neither `fly.toml` nor `Dockerfile` configured explicit `SIGTERM` shutdown signals/grace timeouts (`STOPSIGNAL SIGTERM`, `kill_signal = "SIGTERM"`), and healthcheck paths were hardcoded to `/api/health` without allowing drain-aware `/readyz` probes.
2. **Quoted-Key `valdevra.config.*` Inspection & Strict Release Gate (`src/valdevra/cli.ts`, `package.json`)**: `inspectValdevraProject()` failed to parse JSON-quoted property keys (`"appName"`, `"target"`, `"routing"`, `"port"`) emitted by `valdevra init`, `valdevra deploy` lacked `--health-path`, and `release:dry-run` still executed `audit a11y/seo/security` without `valdevra lint` or `--strict`.
3. **Interactive Studio Deployer Parity (`src/components/CliView.tsx`, `src/components/ProWorkbenches.tsx`)**: Neither `CliView` nor `MultiTenancyCloudWorkbench` exposed a readiness probe toggle (`/api/health` vs `/readyz`) for container deployments or the `--strict` audit command preset.

## Decision
1. **Harden Deployer Bundles (`src/valdevra/deployers.ts`)**:
   - Add `healthPath?: string` to `GenerateDeployBundleOptions`, fail-closed `sanitizeHealthPath()` (rejecting control characters, whitespace, queries/fragments, and `.` / `..` path traversal), `STOPSIGNAL SIGTERM` in `Dockerfile`, `kill_signal = "SIGTERM"` + `kill_timeout = "5s"` in `fly.toml`, shared secret-safe `.dockerignore` across both `docker-node` and `fly-io`, and `Container Secret & Layer Hygiene` diagnostics in `createDeploymentPlan()`.
2. **Upgrade CLI Config Inspection, Deploy Flags & Release Gate (`src/valdevra/cli.ts`, `package.json`)**:
   - Update `inspectValdevraProject()` regexes to accept optional quotes around property keys, add `--health-path <path>` to `valdevra deploy`, and upgrade `npm run release:dry-run` to execute `valdevra lint`, `audit a11y --strict`, `audit seo --strict`, and `audit security --strict`.
3. **Expose Readiness Probe & Strict Audit Controls in Studio (`CliView.tsx`, `ProWorkbenches.tsx`)**:
   - Update the `Audit` preset command in `CliView` to run `--strict` across security, accessibility, and SEO, and expose `/api/health` vs `/readyz` container probe selectors in both `CliView` and `MultiTenancyCloudWorkbench`.

## Consequences
- Generated `docker-node` and `fly-io` container bundles exclude `.env*` secrets from build layers, terminate cleanly with `SIGTERM`, and probe `/api/health` or drain-aware `/readyz` endpoints safely.
- `valdevra inspect` and `valdevra deploy` read both JS/TS and JSON-quoted `valdevra.config.*` manifests reliably, and dry-run releases enforce `100/100` strict lint, security, accessibility, and SEO checks.
