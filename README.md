# Valdevra Web Framework Pro (VWF)

**Valdevra.js (`1.0.0`)** is a modular, TypeScript-first full-stack web framework built around React 18/19 and Node.js 20.11+ / 22+, with unified compatibility across Node.js, portable Web Fetch / Edge Workers, and Browser runtimes.

Repository: [`https://github.com/valdevra/valdevra.js`](https://github.com/valdevra/valdevra.js)

## npm Packages

| Package | Purpose | Runtime Deps |
| --- | --- | --- |
| [`@valdevra/types`](./packages/types) | Shared strict TypeScript contracts (`VwfApplication`, SQL, Telemetry, Auth, Streaming, Codegen) | `0` |
| [`@valdevra/core`](./packages/core) | VWF Kernel (`createValdevraApp`), Signals, Standard Schema v1 Validator, DI, Config, Env, Telemetry, Store, Adapters | `0` |
| [`@valdevra/react`](./packages/react) | React 18/19 integration (`ValdevraProvider`, `useSignal`, `useService`, `VwfErrorBoundary`, `ValdevraIsland`, `./server` SSR helper) | `0` (`react` peer) |
| [`@valdevra/server`](./packages/server) | Router, Middleware, Edge Fetch Adapter, Jobs/Cron, Repository/Migrations, JWT/RBAC, Streaming SSR, OpenAPI, Codegen | `0` (`express`/`ws` optional) |
| [`@valdevra/cli`](./packages/cli) | Zero-dep CLI (`create`, `generate resource`, `generate plugin`, `test`, `typecheck`, `lint`, `build`, `doctor`, `audit`) | `0` |

## Quick Install

```bash
# Core + Server + React bindings (published under npm `latest`)
npm install @valdevra/core @valdevra/server @valdevra/react

# Scaffold a new project with the CLI
npx @valdevra/cli create my-pro-app --target node
```

## Verification & Release Checks

```bash
# Build self-contained ESM dist bundles & .d.ts declarations for all 5 npm packages
npm run build:packages

# Strict TypeScript verification across all workspace packages and VWF core engines
npm run typecheck:strict && npm run lint

# Run workspace package test suites & full 23-suite compatibility + browser isolation matrix
npm run test:workspaces
npm run test:compatibility

# Pack all 5 npm tarballs and verify isolated NodeNext TypeScript + Node runtime install
npm run pack:check

# Full release gate (builds packages, runs all suites, and validates npm tarballs)
npm run release:dry-run

# Synchronize a SemVer release bump (PATCH / MINOR / MAJOR) across all packages & SDK constants
npm run version:packages -- 1.0.1

# Publish all 5 packages in topological order (auto-targets `latest` for stable SemVer)
node scripts/publish-packages.mjs --dry-run
```

## Architecture & Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Layer boundaries, runtime lifecycle, and package dependency graph
- [COMPATIBILITY.md](./COMPATIBILITY.md) — Verified Node.js/TypeScript/Edge matrix, peer dependencies, and adapter contracts
- [ROADMAP.md](./ROADMAP.md) — Subsystem status matrix (`IMPLEMENTED` vs `PLANNED` VWF engines)
- [SECURITY.md](./SECURITY.md) — Cryptographic guarantees, SQL parameterization, redaction, and vulnerability reporting
- [CHANGELOG.md](./CHANGELOG.md) — Release notes for `1.0.0` (`latest`) and SemVer release history
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Strict TypeScript, package isolation, and PR standards
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — Contributor Covenant 2.1 community standards
- [LICENSE](./LICENSE) — MIT License
