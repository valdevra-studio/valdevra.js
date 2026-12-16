# Valdevra Web Framework Pro (VWF) Architecture

VWF separates framework and AI agent responsibilities across five clean layers so Node.js servers, portable Edge Workers (`Request -> Response`), and React 18/19 UI trees share strict TypeScript contracts without coupling server internals or Node built-ins into client bundles.

## 1. Layer Breakdown (11 Modular Zero-Dep Packages)

1. **Contract Layer (`@valdevra/types`)**
   - Pure TypeScript interfaces and status contracts (`VwfRuntimeContext`, `TableDefinition`, `TraceRecord`, `PolicyRule`, `StreamingIslandSlot`, `GeneratedScaffoldFile`, `AiModelAdapter`, `AiEvent`, `AiTool`, `AiAgent`).
   - Zero runtime footprint.

2. **Core Kernel (`@valdevra/core`)**
   - **Lifecycle & Governance (`runtime.ts`, `governance.ts`)**: `createValdevraApp()` coordinates `idle -> initializing -> booted -> ready -> shutting_down -> stopped`, topological module & plugin resolution, capability registries (`defineCapability()`), secret providers (`createSecretManager()`), and tamper-evident hash-chained audit logs (`createAuditLog()`).
   - **Native Component & Rendering Engine (`view.ts`)**: Independent zero-React UI component system and fine-grained O(1) DOM renderer (`h`, `Fragment`, `defineComponent`, `Show`, `For`, `Dynamic`, `ErrorBoundary`, `Suspense`, `lazyComponent`, `provideContext`/`useComponentContext`, `onMount`/`onCleanup`, `mountView`, `hydrateIslands`, `renderViewToString`, `renderViewToStream`, `renderValdevraPage`) with injectable `DomDocumentAdapter`.
   - **Reactivity, Validation, DI & Telemetry (`signals.ts`, `validator.ts`, `di.ts`, `telemetry.ts`, `adapters.ts`)**: Fine-grained `signal`/`computed`/`batch`, zero-dep `v.*` validator (`~standard` v1), cyclic-safe DI scopes, W3C `traceparent` + p50/p95/p99 histograms, and ecosystem bridges (`@valdevra/core/adapters`).

3. **Modular AI Platform (`@valdevra/ai-core`, `@valdevra/ai-models`, `@valdevra/ai-agents`, `@valdevra/ai-memory`, `@valdevra/ai-protocols`, `@valdevra/ai-evals`)**
   - **Contracts & Tooling (`@valdevra/ai-core`)**: Model registry, mock model adapter, typed `defineTool()`, sub-agent wrapping (`createAgentTool()`), HITL approvals (`createApprovalManager()`), and budget/permission-aware `createToolExecutor()`.
   - **Multi-Provider Models (`@valdevra/ai-models`)**: Zero-dep Web `fetch` adapters (`./openai`, `./anthropic`, `./gemini`, `./ollama`), structured object extraction (`generateStructuredObject()`), and fallback/cost-aware routing (`createModelRouter()`).
   - **Stateful Agents & Workflows (`@valdevra/ai-agents`)**: `createLlmAgent()` (delegation, tool loops, planners), `createRunner()` (durable HITL pause/resume), `createMemorySessionService()`, and `Sequential` / `Parallel` / `Loop` / `Graph` orchestrators.
   - **Hybrid Memory & Protocols (`@valdevra/ai-memory`, `@valdevra/ai-protocols`)**: Hybrid keyword + cosine vector search (`createMemoryService()`), RAG vector store, versioned artifact bridge, MCP JSON-RPC 2.0 server/client (`./mcp`), OpenAPI toolsets (`./openapi`), and Agent-to-Agent discovery/RPC (`./a2a`).
   - **Observability, Guardrails & Evals (`@valdevra/ai-evals`)**: W3C AI span instrumentation (`createAiObservabilityPlugin()`), `composeGuardrails()` (prompt-injection & PII redaction), offline trace recording/replay, and multi-turn trajectory evaluation (`runAgentEvaluation()`).

4. **Optional React Adapter Layer (`@valdevra/react`)**
   - Strictly optional integration package (`@valdevra/react` browser-safe; `@valdevra/react/server` isolates `react-dom/server` and RSC Flight compiler helpers). Core Valdevra applications do not require React.
   - Provides `<ValdevraProvider>`, `useSignal`, `useComputed`, `useStore`, `useService`, `useAiAgentRun`, `<AiExecutionInspector>`, `<ValdevraRscOutlet>`, `callRscAction()`, `<VwfErrorBoundary>`, `<VwfSuspenseBoundary>`, and `<ValdevraIsland>`.

5. **Server, Edge & CLI Layer (`@valdevra/server`, `@valdevra/cli`)**
   - **Routing, Multi-Tenancy, Data, GraphQL & Native View SSR (`@valdevra/server`)**: Web Fetch (`Request -> Response`), optional Express/WS, multi-tenant resolution & row/key isolation (`tenancy.ts`), zero-dep GraphQL API Engine + N+1 `DataLoader` (`graphql.ts`), RSC Flight Wire streaming (`rsc.ts`), Native View SSR/streaming helpers (`renderViewToString`, `renderViewToStream`, `renderValdevraPage`), parameterized SQL repositories (`postgres`/`sqlite`), HS256 JWT/API keys/RBAC, workflow DAGs, versioned artifact storage + AWS S3/R2 SigV4 & GCS cloud backends (`cloudArtifacts.ts`), streaming SSR (`ReadableStream`), OpenAPI 3.1 + TS SDK compiler, and `@valdevra/server/adapters`.
   - **Tooling & Edge Deployers (`@valdevra/cli`)**: Zero-dependency CLI supporting `create`, `dev`, `start`, `build`, `inspect [all|routes|ai]`, `deploy [cloudflare-workers|vercel-edge|deno-deploy|fly-io|docker-node]`, `generate [view|resource|route|component|api|schema|middleware|plugin|graphql|rsc|agent|tool|workflow|eval|mcp-server]`, `migrate`, `test`, `lint`, `typecheck`, `doctor`, and `audit`.
