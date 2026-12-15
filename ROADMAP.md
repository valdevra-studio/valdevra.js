# VWF Roadmap & Implementation Matrix

Every capability in this repository is tracked honestly against compiled code, automated tests, and verified builds:

- **PLANNED**: Specified in the VWF architecture directive, not yet implemented.
- **IN PROGRESS**: Active architecture or adapter design underway.
- **IMPLEMENTED**: Source code exists in the repository with strict TypeScript types.
- **TESTED**: Verified via automated `node --test` / `tsx --test` assertions.
- **VERIFIED**: Exercised end-to-end against strict TypeScript, packed npm tarballs, and live server/browser checks.
- **RELEASED**: Included in the `@valdevra/*` `1.0.0` (`latest`) package set.

| Engine / Subsystem | Status | Location | Notes |
| --- | --- | --- | --- |
| Core Application Runtime & Pro SDK (`createValdevraApp`, `definePlugin`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/runtime.ts`, `packages/core` | Topological module & priority-ordered plugin resolution, prioritized `onHook`, SemVer guard, typed context keys (`createContextKey`), health checks, `runInRequestScope` |
| Governance: Typed Capabilities, Secret Providers & Audit Log | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/governance.ts`, `packages/core` | `defineCapability()`, `createCapabilityRegistry()`, `createSecretManager()`, `createAuditLog()` hash chain |
| Subpath Ecosystem Adapters (`@valdevra/core/adapters`, `@valdevra/server/adapters`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `packages/core/src/adapters.ts`, `packages/server/src/adapters.ts` | Loggers, Standard Schema v1, Redis cache, SQL pools, secret providers, Fetch/Node HTTP, Artifact/Workflow backends |
| Signals, Store, Scoped State & SWR Cache | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/signals.ts`, `store.ts` | DAG reactivity, undo/redo snapshots, `createScopedStateManager`, SWR deduplication |
| Zero-Dep Validator & Env Loader | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/validator.ts`, `env.ts` | Runtime schema builder, `v.date()`, `v.coerce.*`, JSON Schema export, Standard Schema v1 (`~standard`) |
| DI Container | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/di.ts` | Symbol-token identity, singleton/scoped/transient lifetimes, cycle detection, `.dispose()` |
| React 18/19 Engine (`@valdevra/react` + `@valdevra/react/server`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/react.tsx`, `packages/react` | `useSignal`, `useComputed`, `useStore`, `useService`, `useAiAgentRun`, `AiExecutionInspector`, SSR helper |
| Router, Middleware, Edge Fetch, Streaming SSR & SSE | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/router.ts`, `edgeHttp.ts`, `streaming.ts` | Web `Request -> Response`, CORS allowlists, CSRF, ETag `304`, `ReadableStream` SSR + islands + SSE |
| Workflow & DAG Orchestration Engine | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/workflow.ts`, `packages/server` | `runSequential`, `runParallel`, `runLoop`, `runBranch`, `createWorkflowEngine()` checkpoint `resume()` |
| Versioned Artifact Storage, SQL Repositories & Auth/RBAC | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/artifacts.ts`, `repository.ts`, `auth.ts` | SHA-256 artifacts + signed URLs, parameterized `postgres`/`sqlite` SQL + migrations, HS256 JWT + API keys + RBAC |
| Observability, Background Jobs, Cron, EventBus & WebSockets | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/telemetry.ts`, `jobs.ts`, `realtime.ts` | W3C `traceparent`, Prometheus export, priority retry/DLQ queue, 5-field cron, `/ws/channels` |
| AI Core, Tooling & Multi-Provider Models (`@valdevra/ai-core`, `@valdevra/ai-models`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/ai/`, `packages/ai-core`, `packages/ai-models` | Typed tools, HITL approval gates, `OpenAI`/`Anthropic`/`Gemini`/`Ollama` adapters, structured output, fallback/cost router |
| AI Agents, Stateful Sessions & Workflows (`@valdevra/ai-agents`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/ai/agents/`, `packages/ai-agents` | `LlmAgent`, `AiRunner` pause/resume, `PlanReActPlanner`, `Sequential`/`Parallel`/`Loop`/`Graph` sub-agents |
| AI Memory, RAG, MCP, OpenAPI Toolsets & A2A (`@valdevra/ai-memory`, `@valdevra/ai-protocols`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/ai/memory/`, `protocols/`, `packages/ai-*` | Hybrid BM25+vector memory, RAG vector store, artifact bridge, MCP JSON-RPC 2.0, A2A server/client |
| AI Observability, Guardrails, Replay & Evals (`@valdevra/ai-evals`, `aiServerRuntime`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/ai/evals/`, `aiServerRuntime.ts`, `packages/ai-evals` | W3C AI spans, PII/injection guardrails, deterministic offline replay, dataset evals, live `/api/valdevra/ai/*` + MCP + A2A server routes |
| Valdevra CLI, AI Generators, Inspector & Studio Workbenches | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/cli.ts`, `codegen.ts`, `packages/cli` | Full-stack & AI scaffolds (`agent`, `tool`, `workflow`, `eval`, `mcp-server`), `inspect [all\|ai]`, `doctor`, Studio UI |
| React Server Components (Flight Wire Protocol) | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/rsc.ts`, `rscClient.tsx`, `packages/react` | Chunked `text/x-component` Flight frames (`M`/`S`/`J`/`E`), async Suspense streaming, `<ValdevraRscOutlet />`, and Server Actions |
| GraphQL API Engine | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/graphql.ts`, `packages/server` | Zero-dep lexer/parser, SDL compiler, `__schema` introspection, depth/complexity limits, `createDataLoader()`, and Web Fetch handler |
| External S3 / GCS Cloud Artifact Storage Adapters | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/cloudArtifacts.ts`, `packages/server/src/adapters.ts` | Web Crypto AWS SigV4 (S3/R2/MinIO) + Google GCS REST adapters with presigned URLs and `ArtifactStorageBackend` parity |
| Multi-Tenancy Engine & Edge Platform CLI Deployers | `IMPLEMENTED` / `TESTED` / `VERIFIED` / `RELEASED` | `src/valdevra/tenancy.ts`, `deployers.ts`, `cli.ts` | Fail-closed tenant resolution (`header`/`subdomain`/`path`/`query`), sliding-window quotas, SQL/cache/artifact isolation, `valdevra deploy` for 5 platforms |
