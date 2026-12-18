# Valdevra.js Pro Compatibility Matrix

Every environment, package boundary, and adapter contract listed below records only what is implemented and verified in this repository. Untested third-party versions are explicitly marked as adapter contracts rather than guaranteed runtime certifications.

## 1. Runtime & Toolchain Matrix

| Target | Status | Tested Version / Evidence |
| --- | --- | --- |
| **Node.js (Native ESM + Strip Types)** | `TESTED` | `Node v22.24.0` (`node --test src/valdevra/valdevra.test.ts` & workspace `.test.ts` suites with zero build step) |
| **CommonJS Interoperability (CJS -> ESM)** | `TESTED` | `Node v22.24.0` (`createRequire()` verified across `@valdevra/core`, `@valdevra/ai-core`, `@valdevra/ai-models`, `@valdevra/ai-agents`, `@valdevra/ai-memory`, `@valdevra/ai-protocols`, `@valdevra/ai-evals`) |
| **TypeScript (Strict Mode & `.d.ts` Emit)** | `TESTED` | `TypeScript 7.0.2` (`strict: true`, `strictNullChecks: true`, `noImplicitAny: true`, `skipLibCheck: false` NodeNext consumer smoke) |
| **Browser Bundle Isolation (Vite / esbuild)** | `TESTED` | `Vite 8.3.0` & `esbuild 0.25.0 --platform=browser` across `@valdevra/core`, `@valdevra/react`, and all 6 `@valdevra/ai-*` packages (0 `node:*` / `react-dom/server` leaks) |
| **Edge Web Fetch Standard** | `TESTED` | `Request -> Response` Web Standard API (`createFetchHandler`, MCP Fetch handler, A2A Fetch handler) |
| **Node.js 20 LTS (`^20.19.0`)** | `TESTED` | Exact minimum `v20.19.0` and `v20.20.2`: complete `release:dry-run` |
| **Node.js 22 LTS (`>=22.12.0`)** | `TESTED` | Exact minimum `v22.12.0`: complete `release:dry-run`; `v22.24.0`: full local CI command sequence |
| **pnpm / npm / Yarn Workspaces** | `SUPPORTED` | `package.json` `"workspaces": ["packages/*"]`, `pnpm-workspace.yaml`, universal semver peer ranges (`^1.0.0`, no `workspace:*`) |

**Generated Node starter requirement:** CLI-generated Node projects declare `engines.node: >=22.18.0` because their `server.ts` and TypeScript test entry run directly with Node's native TypeScript stripping. This starter-specific minimum is higher than the framework repository's own build/test minimum. Scaffold, generated tests, and `/api/health` startup smoke passed locally on Node.js `v26.15.0`; the exact `22.18.0` starter floor has not been tested here.

## 2. Package Boundary Guarantees (All 11 Packages)

| Package | Runtime Dependencies | Peer Dependencies | Boundary Rule |
| --- | --- | --- | --- |
| `@valdevra/types` | None (`0`) | None (`0`) | Pure TypeScript declarations only |
| `@valdevra/core` | None (`0`) | `@valdevra/types` (optional) | Zero `react`, `react-dom`, or `node:*` runtime imports; 19 shared-chunk ESM subpaths (`./signals`, `./validator`, `./view`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, `./security`, `./testing`, `./config`, etc.) |
| `@valdevra/ai-core` | None (`0`) | `@valdevra/core`, `@valdevra/types` (optional) | Portable contracts, tool registry, HITL approvals, `./contracts` & `./tools` |
| `@valdevra/ai-models` | None (`0`) | `@valdevra/core`, `@valdevra/ai-core` | Web `fetch` provider adapters (`./openai`, `./anthropic`, `./gemini`, `./ollama`, `./router`) |
| `@valdevra/ai-agents` | None (`0`) | `@valdevra/core`, `@valdevra/ai-core`, `@valdevra/ai-models` (optional) | Stateful runner, sessions, planners & workflow sub-agents (`./session`, `./planner`, `./runner`, `./orchestration`) |
| `@valdevra/ai-memory` | None (`0`) | `@valdevra/core`, `@valdevra/ai-core` | Hybrid memory, vector store, artifacts bridge & tools (`./rag`, `./artifacts`, `./tools`) |
| `@valdevra/ai-protocols` | None (`0`) | `@valdevra/core`, `@valdevra/ai-core`, `@valdevra/ai-agents` (optional) | Browser/Edge-safe MCP, OpenAPI toolsets & A2A (`./mcp`, `./openapi`, `./a2a`) |
| `@valdevra/ai-evals` | None (`0`) | `@valdevra/core`, `@valdevra/ai-core`, `@valdevra/ai-agents` (optional) | W3C spans, PII/injection guardrails, replay & evals (`./observability`, `./guardrails`, `./replay`, `./eval`) |
| `@valdevra/react` | None (`0`) | `@valdevra/core`, `react` (`^18 \|\| ^19`), `react-dom` (`^18 \|\| ^19`) | Browser-safe hooks (`useSignal`, `useAiAgentRun`, `AiExecutionInspector`); SSR isolated in `./server` |
| `@valdevra/server` | None (`0`) | `@valdevra/core`, `express` (optional), `ws` (optional) | HTTP, SQL pools, R/W replicas, multi-DB registry, Unit-of-Work, transactional rollback, auth/OAuth2/OIDC, jobs, workflows, unified object storage & local disk/S3/GCS adapters, streaming SSR, SSG/ISR, OpenAPI & codegen |
| `@valdevra/cli` | None (`0`) | `@valdevra/core`, `@valdevra/server` | Zero-dependency Node CLI (`create`, `dev`, `build`, `preview`, `cache`, `bench`, `lint`, `generate`, `migrate`, `doctor`, `audit`) |

## 3. Ecosystem Adapter Contracts (`src/valdevra/adapters.ts`)

| Adapter | Contract Interface | Integrated Ecosystem Targets | Verification Status |
| --- | --- | --- | --- |
| **Logging** | `ValdevraLoggerAdapter` | Built-in `createLogger`, Pino (`pino`), Winston (`winston`), `console` | `TESTED` |
| **Validation** | `ValidationAdapter<T>` | Built-in `v.*` (`~standard` v1), Standard Schema v1 (Zod 3.24+/4, Valibot 1+, ArkType), Zod `.safeParse()` | `TESTED` |
| **Cache** | `CacheAdapter` | Built-in true-LRU byte-bounded memory cache (`createMemoryCacheAdapter`), paginated `SCAN` Redis (`ioredis`, `node-redis` via `adaptRedisLikeCache`), plus `createTagCache`, O(1)-tag `createDistributedCache`, L1+L2 `createTieredCache`, `createRequestCache`, `createCacheRegistry`, and `checkCacheHealth` | `TESTED` |
| **Database** | `DatabaseDriverAdapter` | Built-in `createRepository` (`insertOn`/`executeOn`), `createConnectionPool`, `createReadWriteDatabase`, `createDatabaseRegistry`, `createUnitOfWork`, safe retries & `adaptSqlPool` with client pinning for `pg` / SQLite pools | `TESTED` |
| **Authentication** | `AuthProviderAdapter` | Built-in HS256 JWT + API keys, or external OIDC/OAuth/session verifiers via `authenticateWithProvider` | `TESTED` |
| **HTTP Server** | `HttpServerAdapter` | Portable `Request -> Response` (`createFetchHandler`), `createNodeHttpRequestListener`, optional Express `mountEndpoints` | `TESTED` |
| **Testing** | `TestRunnerAdapter` | Built-in `createTestSuite`, `node:test`; Vitest/Jest adapter contract | `TESTED` |
| **Storage** | `ObjectStorageAdapter` | Built-in memory (`createMemoryStorageAdapter`), Node local disk (`createLocalStorageAdapter`), versioned artifact/S3/R2/GCS bridges (`createArtifactStorageAdapter`) | `TESTED` |

## 4. Automated Verification Commands

- `npm run typecheck:strict` — Strict TypeScript check (`strict`, `strictNullChecks`, `noImplicitAny`) across all 11 packages.
- `npm run check:declarations` — Emits `.d.ts` declaration files across all workspace modules.
- `npm run test:workspaces` — Executes independent suites for all 11 `@valdevra/*` workspace packages.
- `npm run test:compatibility` — Runs strict typecheck, `.d.ts` emit, browser bundle isolation checks across core, react, and all 6 AI packages (`esbuild --platform=browser`), plus `src/valdevra/valdevra.test.ts`. Uses the existing `tsx` runtime until Node's native type stripping is enabled by default (Node 22.18+, 23.6+, or 24+).
- `npm run pack:check` — Packs all 11 npm tarballs, verifies `tsconfig` (`NodeNext`, `skipLibCheck: false`), runs smoke scripts in Node & `tsx`, and tests CJS `createRequire` interop.
- `npm run valdevra -- doctor` — Runs Node.js compatibility, AI platform package checks, AI static scan, and 15-check Universal Pro Audit.
- `npm run test:production-server` — Starts the built server on loopback and checks its production HTML, JavaScript asset, and 16 concurrent asset requests (not the Vite dev server); run `npm run build` first.
- `npm run valdevra -- audit security` / `npm run valdevra -- audit a11y` — Run the repository's static security and HTML accessibility checks.
