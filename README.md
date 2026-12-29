# Valdevra Web Framework Pro (VWF)

**Valdevra.js (`1.1.2` source workspace)** is a modular, TypeScript-first full-stack web and AI agent framework with optional React 18/19 bindings. The published `valdevra` package declares Node.js `>=20.11.0`, Web Fetch / Edge Workers, and browsers (the framework repository itself uses `^20.19.0 || >=22.12.0` for Vite 8, and the CLI-generated Node starter requires `>=22.18.0`).

Repository: [`https://github.com/valdevra/valdevra.js`](https://github.com/valdevra/valdevra.js)

> The workspace version is not a promise of npm availability. Check the registry for the latest published package version before installing.

Start with the [Getting Started guide](./docs/GETTING_STARTED.md), or choose a package below.

## Unified Public Package (`valdevra`)

Valdevra.js publishes as **one unified public npm package — [`valdevra`](./packages/valdevra)** — with **0 external runtime dependencies** and optional peer dependencies (`react`, `react-dom`, `express`, `ws`). The `11` internal packages below stay `"private": true` inside this repository to preserve strict modular boundaries.

| Internal Workspace (`private`) | Unified Subpath(s) in `valdevra` | Purpose | Runtime Deps |
| --- | --- | --- | --- |
| [`@valdevra/types`](./packages/types) | `./types` | Shared strict TypeScript contracts (`VwfApplication`, SQL, Telemetry, Auth, Streaming, Codegen, AI contracts) | `0` |
| [`@valdevra/core`](./packages/core) | `.`, `./core`, plus `21` subpaths (`./signals`, `./ui`, `./form`, `./router`, `./data`, ...) | VWF Kernel (`createValdevraApp`), Native View Engine, 67 opt-in UI components (`./ui`), Multi-Layer Caching, Forms, Compiler, Scoped CSS, i18n, SEO/A11y, Security, Governance, Integrations, Signals, Validator, DI, Telemetry, Testing, Config | `0` |
| [`@valdevra/ai-core`](./packages/ai-core) | `./ai`, `./ai/core` | Unified AI model/tool/HITL contracts (`createModelRegistry`, `createMockModel`, `defineTool`, `createAgentTool`, `createApprovalManager`, `createToolExecutor`) | `0` |
| [`@valdevra/ai-models`](./packages/ai-models) | `./ai/models` | Zero-dep OpenAI, Anthropic, Gemini, and Ollama providers + structured JSON extraction + fallback/cost-aware `createModelRouter()` | `0` |
| [`@valdevra/ai-agents`](./packages/ai-agents) | `./ai/agents` | Stateful agent runtime (`createLlmAgent`, `createRunner`, `createMemorySessionService`, `PlanReActPlanner`, `Sequential`/`Parallel`/`Loop`/`Graph` workflows) | `0` |
| [`@valdevra/ai-memory`](./packages/ai-memory) | `./ai/memory` | Hybrid keyword + vector `createMemoryService()`, `createInMemoryVectorStore()` RAG, versioned artifact bridge, and agent memory tools | `0` |
| [`@valdevra/ai-protocols`](./packages/ai-protocols) | `./ai/protocols` | Model Context Protocol (`createMcpServer`, `createMcpClient`), OpenAPI toolsets (`createOpenApiToolset`), and A2A (`createA2aServer`, `createRemoteA2aAgent`) | `0` |
| [`@valdevra/ai-evals`](./packages/ai-evals) | `./ai/evals` | W3C AI observability (`createAiObservabilityPlugin`), PII/injection guardrails (`composeGuardrails`), offline trace replay, and trajectory evaluation | `0` |
| [`@valdevra/react`](./packages/react) | `./react`, `./react/server` | Optional React 18/19 integration bindings (`ValdevraProvider`, `useSignal`, `useService`, `useAiAgentRun`, `AiExecutionInspector`, `ValdevraRscOutlet`, `VwfErrorBoundary`, `ValdevraIsland`) | `0` (`react` peer) |
| [`@valdevra/server`](./packages/server) | `./server`, `./server/adapters` | Router, Middleware, Static Asset Cache Policies, Render Cache, GraphQL + DataLoader, RSC Flight Wire, Native View SSR, SSG & ISR, Multi-Tenancy, Edge Fetch, Workflows, Object Storage, Edge Deployers, SQL/Pools, JWT/OAuth2/OIDC/RBAC | `0` (`express`/`ws` optional) |
| [`@valdevra/cli`](./packages/cli) | `./cli` + `valdevra` bin | Zero-dep CLI (`create`, `init`, `dev`, `start`, `build`, `analyze`, `preview`, `cache`, `bench`, `lint`, `typecheck`, `inspect`, `generate`, `migrate`, `format`, `upgrade`, `docs`, `info`, `test`, `doctor`, `audit`, `deploy`) | `0` |

## Quick Install

```bash
# Install the single unified package (zero external runtime dependencies)
npm install valdevra
```

```ts
// Modular subpath imports from one install (tree-shaken, shared signal graph)
import { signal, computed } from 'valdevra/signals';
import { v } from 'valdevra/validator';
import { createForm } from 'valdevra/form';
import { createFetchHandler } from 'valdevra/server';
import { createRunner } from 'valdevra/ai';
```

```bash
# Scaffold a new project with the bundled CLI
npx valdevra create my-pro-app --target node
```

## Run the Studio server

Use `npm run dev` for local development. For production, run `npm run build` to generate the Vite assets and Node.js server bundle, then run `npm start`. Configure the bind address with `HOST` and `PORT` (`0.0.0.0:3000` by default; use `127.0.0.1` for a loopback-only server).

## Verification & Release Checks

```bash
# Build self-contained ESM dist bundles & .d.ts declarations for valdevra and 11 internal workspaces
npm run build:packages

# Strict TypeScript verification across all 12 workspace packages and VWF engines
npm run typecheck:strict && npm run lint

# Run workspace package test suites & full compatibility + browser isolation matrix
npm run test:workspaces
npm run test:compatibility

# Pack valdevra + 11 internal tarballs and verify isolated NodeNext TypeScript + Node + CJS consumer install
npm run pack:check

# Validate documentation links, shell references, and TypeScript examples
npm run docs:check

# Full release gate (builds all workspaces, runs all suites, and validates npm tarballs)
npm run release:dry-run

# Reproducible, serial microbenchmark sample (see docs/PERFORMANCE.md)
npm run benchmark:baseline

# Example: prepare the next patch version across all packages & SDK constants
# (or pass an explicit next SemVer such as 1.1.3)
npm run version:packages -- patch

# Preview publishing unified valdevra; this is a dry run (requires built dist/cli/bin.js)
npm run build:packages && node scripts/publish-packages.mjs --dry-run
```

`npm run docs:check` validates local Markdown links and heading anchors, checks npm script/workspace references in shell examples without running them, and type-checks fenced TypeScript/TSX examples. `npm run release:dry-run` includes this documentation gate, builds the Studio server, verifies its production HTML and JavaScript asset on loopback (including 16 concurrent asset requests, without Vite development middleware), and runs the built-in security and accessibility audits.

## Architecture & Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Layer boundaries, runtime lifecycle, independent view engine, and workspace dependency graph
- [docs/CORE_SDK.md](./docs/CORE_SDK.md) — Core SDK v1.1.2 contract specification (`valdevra` / `valdevra/core`, internal `@valdevra/core` — `21` modular subpaths)
- [docs/CAPABILITY_AUDIT.md](./docs/CAPABILITY_AUDIT.md) — 16-group Capability Audit Matrix (Core VWF, Native View Engine, Forms, Compiler, CSS/i18n/SEO/A11y, Security, Workflows, Artifacts, AI Agents, MCP/A2A & Evals)
- [docs/TDR.md](./docs/TDR.md) — Technical Decision Records (TDR-001 to TDR-063)
- [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md) — Core, Optional, and Peer dependency inventory across `valdevra` and 11 internal workspaces
- [docs/PERFORMANCE.md](./docs/PERFORMANCE.md) — Reproducible local microbenchmark method, results, and limitations
- [COMPATIBILITY.md](./COMPATIBILITY.md) — Verified Node.js/TypeScript/Edge matrix, peer dependencies, and adapter contracts
- [ROADMAP.md](./ROADMAP.md) — Evidence-based Subsystem Status Matrix (`PLANNED` through `RELEASED`)
- [SECURITY.md](./SECURITY.md) — Cryptographic guarantees, SQL parameterization, redaction, and vulnerability reporting
- [CHANGELOG.md](./CHANGELOG.md) — Prepared `1.1.2` release notes and SemVer history
- [docs/GETTING_STARTED.md](./docs/GETTING_STARTED.md) — Runtime selection, first endpoint, integrations, and local verification
- [docs/PUBLISHING.md](./docs/PUBLISHING.md) — Publishing `valdevra` manually to GitHub/npm or automatically via GitHub Actions and npm Trusted Publishing (OIDC)
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Strict TypeScript, package isolation, and PR standards
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — Contributor Covenant 2.1 community standards
- [LICENSE](./LICENSE) — MIT License
