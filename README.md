# Valdevra Web Framework Pro (VWF)

**Valdevra.js (`2.0.0-pro`)** is a modular, TypeScript-first full-stack web framework built around React 19 and Node.js 22+, with unified compatibility across Node.js, portable Web Fetch / Edge Workers, and Browser runtimes.

## Workspace Packages (Phase 1 Foundation)

| Package | Purpose | Status |
| --- | --- | --- |
| `@valdevra/types` | Shared strict TypeScript contracts (`VwfApplication`, SQL, Telemetry, Auth, Streaming, Codegen) | `IMPLEMENTED` |
| `@valdevra/core` | VWF Kernel (`createValdevraApp`), Signals, Validator, DI, Config, Env, Telemetry, Store | `IMPLEMENTED` |
| `@valdevra/react` | React 19 integration (`ValdevraProvider`, `useSignal`, `useService`, `VwfErrorBoundary`, `ValdevraIsland`, SSR helper) | `IMPLEMENTED` |
| `@valdevra/server` | Router, Middleware, Edge Fetch Adapter, Jobs/Cron, Repository/Migrations, JWT/RBAC, Streaming SSR, OpenAPI, Codegen | `IMPLEMENTED` |

## Quick Verification Commands

```bash
# Strict TypeScript verification across all workspace packages and VWF core engines
npm run typecheck:strict

# Run framework unit & integration test suite (including Node 22 strip-types compatibility)
npm test
node --test src/valdevra/valdevra.test.ts

# Run workspace package test suites
npx tsx --test packages/core/src/core.test.ts packages/react/src/react.test.tsx packages/server/src/server.test.ts

# Build the Valdevra.js Pro Studio & Workbench frontend
npm run build
```

## Architecture & Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Layer boundaries, runtime lifecycle, and package dependency graph
- [COMPATIBILITY.md](./COMPATIBILITY.md) — Verified Node.js/TypeScript/Edge matrix, peer dependencies, and adapter contracts
- [ROADMAP.md](./ROADMAP.md) — Subsystem status matrix (`IMPLEMENTED` vs `PLANNED` VWF engines)
- [SECURITY.md](./SECURITY.md) — Cryptographic guarantees, SQL parameterization, redaction, and safe HTML/preload rules
- [CHANGELOG.md](./CHANGELOG.md) — Release notes for `2.0.0-pro` and VWF Phase 1
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Strict TypeScript and security standards
- [LICENSE](./LICENSE) — MIT License
