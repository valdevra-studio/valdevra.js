# Valdevra Web Framework Pro (VWF)

**Valdevra.js (`1.1.1` source workspace)** is a modular, TypeScript-first full-stack web and AI agent framework with optional React 18/19 bindings. Its portable core targets Node.js `^20.19.0 || >=22.12.0`, Web Fetch / Edge Workers, and browsers. The CLI-generated Node starter has a separate `>=22.18.0` requirement.

Repository: [`https://github.com/valdevra-studio/valdevra.js`](https://github.com/valdevra-studio/valdevra.js)

> The workspace version is not a promise of npm availability. Check the registry for the latest published package version before installing.

Start with the [Getting Started guide](./docs/GETTING_STARTED.md), or choose a package below.

## npm Packages (`11` Modular Workspaces · `0` External Runtime Dependencies)

| Package | Purpose | Runtime Deps |
| --- | --- | --- |
| [`@valdevra/types`](./packages/types) | Shared strict TypeScript contracts (`VwfApplication`, SQL, Telemetry, Auth, Streaming, Codegen, AI contracts) | `0` |
| [`@valdevra/core`](./packages/core) | VWF Kernel (`createValdevraApp`), Native View Engine (`defineComponent`, `mountView`, `hydrateIslands`), 62 opt-in UI components (`./ui`), Multi-Layer Caching, Forms, Compiler, Scoped CSS, i18n, SEO/A11y, Security, Governance, Signals, Validator, DI, Telemetry, Testing, Config & 20 modular subpath exports | `0` |
| [`@valdevra/ai-core`](./packages/ai-core) | Unified AI model/tool/HITL contracts (`createModelRegistry`, `createMockModel`, `defineTool`, `createAgentTool`, `createApprovalManager`, `createToolExecutor`) | `0` |
| [`@valdevra/ai-models`](./packages/ai-models) | Zero-dep OpenAI, Anthropic, Gemini, and Ollama providers + structured JSON extraction + fallback/cost-aware `createModelRouter()` | `0` |
| [`@valdevra/ai-agents`](./packages/ai-agents) | Stateful agent runtime (`createLlmAgent`, `createRunner`, `createMemorySessionService`, `PlanReActPlanner`, `Sequential`/`Parallel`/`Loop`/`Graph` workflows) | `0` |
| [`@valdevra/ai-memory`](./packages/ai-memory) | Hybrid keyword + vector `createMemoryService()`, `createInMemoryVectorStore()` RAG, versioned artifact bridge, and agent memory tools | `0` |
| [`@valdevra/ai-protocols`](./packages/ai-protocols) | Model Context Protocol (`createMcpServer`, `createMcpClient`), OpenAPI toolsets (`createOpenApiToolset`), and A2A (`createA2aServer`, `createRemoteA2aAgent`) | `0` |
| [`@valdevra/ai-evals`](./packages/ai-evals) | W3C AI observability (`createAiObservabilityPlugin`), PII/injection guardrails (`composeGuardrails`), offline trace replay, and trajectory evaluation | `0` |
| [`@valdevra/react`](./packages/react) | Optional React 18/19 integration bindings (`ValdevraProvider`, `useSignal`, `useService`, `useAiAgentRun`, `AiExecutionInspector`, `ValdevraRscOutlet`, `VwfErrorBoundary`, `ValdevraIsland`, `./server`) | `0` (`react` peer) |
| [`@valdevra/server`](./packages/server) | Router, Middleware (`responseCache` with `Vary`/SWR/`HEAD`), Static Asset Cache Policies (`resolveStaticAssetCachePolicy`), Render Cache (`createRenderCache`), GraphQL + DataLoader, RSC Flight Wire, Native View SSR (`renderViewToString`, `renderViewToStream`, `renderValdevraPage`), SSG & Epoch-Fenced Byte-Bounded ISR (`createIsrEngine`), Multi-Tenancy, Edge Fetch, Workflows, Unified Object Storage (`createStorageDisk`, `createLocalStorageAdapter`, `createStorageRegistry`, `checkStorageHealth`, S3/R2 & GCS), Edge Deployers, SQL + Connection Pools + Read/Write Replicas + Multi-DB Registry + Unit-of-Work + Safe Retries + Transactional Rollback, JWT/OAuth2/OIDC/RBAC, SSR, `./adapters` | `0` (`express`/`ws` optional) |
| [`@valdevra/cli`](./packages/cli) | Zero-dep CLI (`create`, `dev`, `build`, `preview`, `start`, `deploy`, `inspect`, `generate [form\|i18n\|view\|graphql\|rsc\|...]`, `migrate`, `cache`, `bench`, `lint`, `typecheck`, `doctor`, `audit`) | `0` (`core`/`server` peer) |

## Quick Install

```bash
# Independent Full-Stack Core + Server (zero React requirement)
npm install @valdevra/core @valdevra/server
```

```ts
// Granular Core Subpath Imports (tree-shaken, shared signal graph)
import { signal, computed } from '@valdevra/core/signals';
import { v } from '@valdevra/core/validator';
import { createForm } from '@valdevra/core/form';
```

```bash
# Optional React 18/19 adapter + AI Platform packages (zero external runtime dependencies)
npm install @valdevra/react @valdevra/ai-core @valdevra/ai-models @valdevra/ai-agents @valdevra/ai-memory @valdevra/ai-protocols @valdevra/ai-evals

# Scaffold a new project with the CLI
npx @valdevra/cli create my-pro-app --target node
```

## Run the Studio server

Use `npm run dev` for local development. For production, run `npm run build` to generate the Vite assets and Node.js server bundle, then run `npm start`. Configure the bind address with `HOST` and `PORT` (`0.0.0.0:3000` by default; use `127.0.0.1` for a loopback-only server).

## Verification & Release Checks

```bash
# Build self-contained ESM dist bundles & .d.ts declarations for all 11 npm packages
npm run build:packages

# Strict TypeScript verification across all 11 workspace packages and VWF engines
npm run typecheck:strict && npm run lint

# Run workspace package test suites & full compatibility + browser isolation matrix
npm run test:workspaces
npm run test:compatibility

# Pack all 11 npm tarballs and verify isolated NodeNext TypeScript + Node + CJS consumer install
npm run pack:check

# Validate documentation links, shell references, and TypeScript examples
npm run docs:check

# Full release gate (builds all 11 packages, runs all suites, and validates npm tarballs)
npm run release:dry-run

# Reproducible, serial microbenchmark sample (see docs/PERFORMANCE.md)
npm run benchmark:baseline

# Example: prepare the next patch version across all packages & SDK constants
npm run version:packages -- 1.1.1

# Preview publishing all 11 packages in topological order; this is a dry run
node scripts/publish-packages.mjs --dry-run
```

`npm run docs:check` validates local Markdown links and heading anchors, checks npm script/workspace references in shell examples without running them, and type-checks fenced TypeScript/TSX examples. `npm run release:dry-run` includes this documentation gate, builds the Studio server, verifies its production HTML and JavaScript asset on loopback (including 16 concurrent asset requests, without Vite development middleware), and runs the built-in security and accessibility audits.

## Architecture & Documentation

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Layer boundaries, runtime lifecycle, independent view engine, and 11-package dependency graph
- [docs/CORE_SDK.md](./docs/CORE_SDK.md) — `@valdevra/core` v1.1.1 SDK contract specification (`20` modular subpaths)
- [docs/CAPABILITY_AUDIT.md](./docs/CAPABILITY_AUDIT.md) — 16-group Capability Audit Matrix (Core VWF, Native View Engine, Forms, Compiler, CSS/i18n/SEO/A11y, Security, Workflows, Artifacts, AI Agents, MCP/A2A & Evals)
- [docs/TDR.md](./docs/TDR.md) — Technical Decision Records (TDR-001 to TDR-040)
- [docs/DEPENDENCIES.md](./docs/DEPENDENCIES.md) — Core, Optional, and Peer dependency inventory across all 11 packages
- [docs/PERFORMANCE.md](./docs/PERFORMANCE.md) — Reproducible local microbenchmark method, results, and limitations
- [COMPATIBILITY.md](./COMPATIBILITY.md) — Verified Node.js/TypeScript/Edge matrix, peer dependencies, and adapter contracts
- [ROADMAP.md](./ROADMAP.md) — Evidence-based Subsystem Status Matrix (`PLANNED` through `RELEASED`)
- [SECURITY.md](./SECURITY.md) — Cryptographic guarantees, SQL parameterization, redaction, and vulnerability reporting
- [CHANGELOG.md](./CHANGELOG.md) — Prepared `1.1.1` release notes and SemVer history
- [docs/GETTING_STARTED.md](./docs/GETTING_STARTED.md) — Runtime selection, first endpoint, integrations, and local verification
- [CONTRIBUTING.md](./CONTRIBUTING.md) — Strict TypeScript, package isolation, and PR standards
- [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md) — Contributor Covenant 2.1 community standards
- [LICENSE](./LICENSE) — MIT License
