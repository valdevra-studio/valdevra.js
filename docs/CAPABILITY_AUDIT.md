# Valdevra Web Framework Pro (VWF) — Capability Audit & Architecture Matrix

This document audits **Valdevra.js (`1.0.0`)** across **16 architectural groups** covering the core Web Framework Pro kernel, Edge/Node server primitives, React 18/19 bindings, CLI tooling, and the opt-in 6-package **Valdevra AI Platform** (`@valdevra/ai-*`). Every row tracks verified workspace implementation, automated `node:test` coverage, and `npm pack` / `NodeNext` `.d.ts` verification.

## Status Definitions

| Tier | Meaning |
| --- | --- |
| `NOT IMPLEMENTED` | Neither contracts nor implementation exist yet in VWF. |
| `PLANNED` | Scoped for a future VWF release; documented on the roadmap. |
| `PARTIALLY IMPLEMENTED` | Core contracts or adapters exist, with documented gaps remaining. |
| `IMPLEMENTED` | Complete strict TypeScript source exists across workspace exports. |
| `TESTED` | Covered by automated `node --test` / `tsx --test` assertions in workspace test suites. |
| `PRODUCTION VERIFIED` | Verified across `typecheck:strict`, `.d.ts` emit, browser bundle isolation, packed npm tarballs, and live server/UI checks. |

---

## 1. Opt-In Modular AI Boundary Guarantee

Per VWF architectural boundaries:
- `@valdevra/core`, `@valdevra/react`, and `@valdevra/server` maintain **zero coupling** to LLM providers; web-only applications never bundle AI runtime code.
- Applications opting into AI capabilities compose any subset of the 6 zero-dependency `@valdevra/ai-*` packages (`ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals`), all verified against `esbuild --platform=browser`, Node ESM, CommonJS `createRequire`, and `skipLibCheck: false` `.d.ts` builds.

---

## 2. Capability Audit Across 16 Architectural Groups

### Group 1 — Application Architecture
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Central App Kernel & Factory | Central `App` & lifecycle | `createValdevraApp()`, `AppConfig`, `init`/`start`/`ready`/`stopping`/`stopped` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Runtime Detection & Context | Runtime env & invocation context | `detectRuntimeEnvironment()`, `VwfContextKey<T>`, `runInRequestScope()` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Topological Modules & Resource Cleanup | Dependency lifecycle & disposal | `registerModule()` DAG sort + cycle guard, `registerResource()`, `Symbol.asyncDispose` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Runtime Discovery & Diagnostics | Service / capability introspection | `diagnose()`, `getCapabilities()`, `registerHealthCheck()`, `checkHealth()` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Independent Component System | Zero-React composition, keyed LIS, portals, memo & validation | `defineComponent()`, `h()`, `Show`, keyed LIS `For`, `Dynamic`, `Slot`/`useSlots()`, `Portal`, `useId()`, `memoComponent()`, `ErrorBoundary` (`reset`), `provideContext()`, `onMount()`/`onCleanup()`/`onErrorCaptured()` | `@valdevra/core/view` | `PRODUCTION VERIFIED` |
| Reactive Form Engine | Signals, async AbortController, `FormData`, DOM bind, drafts, arrays & React hooks | `createForm()`, `canonicalizeFormPath()`, `parseFormData()`, `fromFormData()`, `fieldArray()`, `bindFormElement()`, `persistDraft`, `useForm()`/`useFormField()`/`useFieldArray()` | `@valdevra/core` / `@valdevra/react` | `PRODUCTION VERIFIED` |
| Scoped CSS, Tokens & Content-Hashed Assets | Nesting, escape-safe scoping, CSS Modules `composes`, design tokens, plugins & SRI manifests | `scopeCss()`, `compileCssModule()`, `defineDesignTokens()`, `processCss()`, `createStyleRegistry()`, `extractCriticalCss()`, `orderStyleLayers()`, `renderFontFaceCss()`, `renderResponsivePicture()`, `buildAssetManifestAsync()`, `renderAssetPreloadTags()` | `@valdevra/core/styles` | `PRODUCTION VERIFIED` |
| Internationalization (i18n) & RTL | Path/query/cookie/header detection, plurals, strict lookups, `formatList`, `hreflang` & parity | `createI18n()` (`tStrict`/`preloadLocales`/`loadingLocales`/`getDocumentAttributes`/`formatList`), `detectLocaleFromRequest()`, `localizePath()`, `stripLocalePrefix()`, `buildHreflangAlternates()`, `serializeLocaleCookie()`, `validateCatalogCompleteness()` | `@valdevra/core/i18n` | `PRODUCTION VERIFIED` |
| Configuration & Environment Management | Multi-env layers, `.env` interpolation, atomic overrides & redaction | `defineConfigSchema()`, `createConfigStore()`, `parseDotEnv()`, `loadEnvHierarchy()`, `pickClientEnv()`, `getPublicConfig()`, `toSafeJson()`, `explain()`, `diagnose()` | `@valdevra/core/config` | `PRODUCTION VERIFIED` |

### Group 2 — Execution & Orchestration
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Sequential / Parallel / Loop / Branch | Deterministic step orchestration | `runSequential()`, `runParallel()`, `runLoop()`, `runBranch()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Dependency-Aware Task DAG & Resume | Resumable graph workflows | `createWorkflowEngine()` cycle/dep validation, waves, `resume(runId)` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Background Jobs & Cron | Async worker queue | `createJobQueue()` priority queue, backoff retries, DLQ, `createCronScheduler()` | `@valdevra/server` | `PRODUCTION VERIFIED` |

### Group 3 — Typed Capabilities & Tooling Contracts
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Schema-Validated Input & Output | Sync/async schema combinators + JSON Schema | `defineEndpoint()`, `defineCapability()`, `v.*` (`safeParseAsync`/`superRefine`/`discriminatedUnion`/`tuple`/`intersection`) / `StandardSchemaV1` | `@valdevra/core` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Typed Capability Registry & Quotas | Progress, permissions & concurrency | `createCapabilityRegistry()`, `reportProgress()`, `requiredPermissions`, `maxConcurrent` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Adapter-Based External Providers | Tree-shakeable adapter subpaths | `@valdevra/core/adapters` & `@valdevra/server/adapters` | `@valdevra/core` / `@valdevra/server` | `PRODUCTION VERIFIED` |

### Group 4 — State, Sessions & Persistence
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Multi-Scope State Isolation | Isolated session/app state scopes | `createScopedStateManager()` (`app`/`user`/`session`/`request`/`temp` + TTL) | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Signals DAG, Effect Scopes, Proxy Collections & Store | Push-pull zero-glitch DAG, early cutoff, scopes, `O(1)` selector, Map/Set/Array proxies & snapshots | `signal()`, `computed()`/`writableComputed()`, `effectScope()`/`onScopeDispose()`, `createSelector()`, `reactive()` (`Map`/`Set`/batched `Array`), `shallowReactive()`, `readonly()`, `markRaw()`, `watch()`/`watchEffect()`, `createStore()`, `createAsyncResource()`, `onReactiveTrace()` | `@valdevra/core` (`./signals`, `./store`) | `PRODUCTION VERIFIED` |
| Typed SQL Persistence & Migrations | Parameterized SQL CRUD & idempotent seeds | `defineTable()`, `createRepository()`, `compileSqlQuery()`, `migrateUpOn()`, `createSeedRunner()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Database Pools, Replicas & Unit-of-Work | Pooling, R/W routing, multi-DB, UoW, retries & health probes | `createConnectionPool()`, `createReadWriteDatabase()`, `createDatabaseRegistry()`, `createUnitOfWork()`, `createInstrumentedDriver()`, `createRetryableDriver()`, `checkDatabaseHealth()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Multi-Tenancy Isolation & Quotas | Tenant resolution & row scoping | `createTenantRegistry()`, `resolveTenantFromRequest()`, `tenantMiddleware()`, `scopeWhereByTenant()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Pluggable, Tiered, Distributed & Tag LRU Cache | Deterministic keys, L1+L2, O(1) distributed tags, SWR, Redis SCAN, registry & health | `buildCacheKey()`, `createTagCache()`, `createDistributedCache()`, `createTieredCache()`, `createRequestCache()`, `createCacheRegistry()`, `checkCacheHealth()`, `createMemoryCacheAdapter()`, `adaptRedisLikeCache()` | `@valdevra/core` (`./store`, `./adapters`) | `PRODUCTION VERIFIED` |

### Group 5 — Events, Callbacks & Plugins
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Deterministic Plugin Priorities | Ordered dependency plugins | `definePlugin({ priority })` priority-aware topological sort | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Prioritized Lifecycle Hooks | Before/After callbacks | `onHook(phase, handler, { priority })` + `registerExtensionPoint()` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Permission Boundaries & EventBus | Sandbox guards & pub-sub | `allowedPluginPermissions`, `ctx.assertPermission()`, `createEventBus()` | `@valdevra/core` / `@valdevra/server` | `PRODUCTION VERIFIED` |

### Group 6 — Streaming & Resumability
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| HTTP Streaming & Chunked SSR | Incremental HTML & React SSR | `renderStreamingSsr()` `ReadableStream`, async `<template>` islands, `@valdevra/react/server` | `@valdevra/server` / `@valdevra/react` | `PRODUCTION VERIFIED` |
| React Server Components (Flight Wire) | Chunked server/client wire trees | `renderRscFlightStream()`, `defineClientReference()`, `ValdevraRscOutlet`, `callRscAction()` | `@valdevra/server` / `@valdevra/react` | `PRODUCTION VERIFIED` |
| GraphQL API Engine & DataLoader | Zero-dep GraphQL parser & batching | `defineGraphqlSchema()`, `executeGraphql()`, `createGraphqlHandler()`, `createDataLoader()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| WebSocket & SSE Real-Time Channels | Multi-room hub, RBAC, heartbeats & SSE bridge | `createRealtimeHub()`, `createMemoryRealtimeAdapter()`, `createSseSubscription()`, `createChannelClient()`, live `/ws/channels` & `/api/valdevra/channels/:room/events` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Checkpointed Workflow & SSE | Durable resume & SSE frames | `WorkflowCheckpointStore.resume()`, `createSseStream()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| HTTP Response Cache, Render Cache & Static Assets | `Vary`/SWR/`Set-Cookie` fail-closed caching & immutable asset policies | `responseCache()`, `createRenderCache()`, `resolveStaticAssetCachePolicy()`, `createStaticAssetResponse()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Native DOM Engine, Non-Destructive Hydration & Streaming | Fine-grained O(1) DOM, in-place hydration & CSP-safe SSR streams | `mountView()`, non-destructive `hydrateView()`, auto `hydrateIslands()`, `renderViewToString()`, `renderViewToStream()` (`timeoutMs`/`AbortSignal`/`nonce`), `renderValdevraPage()` | `@valdevra/core/view` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Isomorphic Router, History, Layouts & SSG/ISR | Typed routes, middleware, SWR cache, browser history, Web Fetch dispatch & ISR | `defineTypedRoute()`, `createRouter()`, `bindBrowserRouter()`, `createRouteRequestHandler()`, `createRemoteRouteClient()`, `generateRouteManifest()`, `compileFileRoutes()`, `buildStaticSite()`, `createIsrEngine()`, `revalidateTag()` | `@valdevra/core/router` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Data Loading, SafeWire, Deferred Streaming & Server Actions | Loaders, cyclic wire graphs, out-of-order NDJSON, SWR client, CSRF actions & hooks | `defineDataLoader()`, `deferData()`, `encodeDeferredNdjsonStream()`, `serializeWireData()`/`deserializeWireData()`, `createDataClient()`, `createDataLoaderHandler()`, `defineAction()`, `createActionCsrfManager()`, `createActionRegistry()`, `createActionHandler()`, `createActionClient()`, `toFormRouterAdapter()`, `useDataQuery()`, `useServerAction()` | `@valdevra/core/data` / `@valdevra/server` / `@valdevra/react` | `PRODUCTION VERIFIED` |
| Standalone Compiler & Chunk Pipeline | Lexical scanner, plugins, shared chunks, tree-shaking, VLQ `names` maps & dual-target | `compileValdevraSource()`, `compileValdevraProject()`, `compileValdevraDualTarget()`, `defineCompilerPlugin()`, `buildSourceMapV3()`, `createCompilerCache()`, `createIncrementalCompiler()` | `@valdevra/core/compiler` / `@valdevra/cli` | `PRODUCTION VERIFIED` |

### Group 7 — Artifact & File Infrastructure
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Unified Object Storage, Local Disk & Lifecycle | Streaming, quotas, MIME magic-byte, ACLs, HTTP range, lifecycle & health | `createStorageDisk()`, `createLocalStorageAdapter()`, `createMemoryStorageAdapter()`, `createArtifactStorageAdapter()`, `createStorageRegistry()`, `checkStorageHealth()` | `@valdevra/server` (`./adapters`) | `PRODUCTION VERIFIED` |
| Versioned Artifact Store | Versioning + SHA-256 + quotas | `createArtifactStore()`, `openReadStream()`, `purgeExpired()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Signed Artifact & Storage URLs | Scoped & single-use tokens | `createSignedAccessUrl()`, `loadWithToken()`, `disk.createSignedUrl()`, `S3ArtifactBackend.presignPutUrl()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| S3 / R2 & GCS Cloud Object Backends | Zero-dep paginated cloud adapters | `createS3ArtifactBackend()`, `signAwsV4Request()`, `createGcsArtifactBackend()` (multi-page listing + presign PUT/GET) | `@valdevra/server` (`./adapters`) | `PRODUCTION VERIFIED` |

### Group 8 — Security Architecture
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Authentication, Sessions, MFA & OAuth2/OIDC | Sessions, JWT rotation, TOTP, PBKDF2, OIDC/JWKS & RBAC | `createServerSessionStore()`, `sessionMiddleware()`, HS256 JWT (`jti`, `rotateToken()`, `revokeToken()`), `createTotpManager()`, `createOneTimeTokenStore()`, `createOAuth2Client()`, `createOidcClient()`, `verifyJwtWithJwks()`, `createPasswordHasher()`, `createAccountLockoutManager()`, `definePolicy()` | `@valdevra/server` | `PRODUCTION VERIFIED` |
| Runtime & Boundary Guards | Allowlist HTML/URL, headers, DNS-rebinding SSRF, prototype guards, CSRF & HMAC | `buildSecurityHeaders()`, `generateCspNonce()`, `buildCspHeader()`, `resolveSafePath()`, `validateOutboundUrl()`, `validateOutboundUrlAsync()`, `createSafeFetch()`, `validateUploadFile()`, `sanitizeUrl()`, `sanitizeHtmlSubset()`, `sanitizeObjectKeys()`, `safeJsonParse()`, `createCsrfTokenManager()`, `createRequestSigner()`, `createRateLimiter()`, `constantTimeEqual()`, `auditSecurityConfig()` | `@valdevra/core/security` | `PRODUCTION VERIFIED` |
| Secret Providers & Redaction | Credential isolation | `createSecretManager()`, `SecretEnvelope` (`[REDACTED]`), `redactText()`, cyclic `redactObject()`, `rotateSecret()` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Tamper-Evident Security Audit Log | Hash & HMAC audit chain | `createAuditLog()`, FNV-1a + eviction anchors `verifyIntegrity()`, HMAC-SHA256 `recordAsync()`/`verifyCryptographicIntegrity()`, `exportNdjson()` | `@valdevra/core` | `PRODUCTION VERIFIED` |

### Group 9 — Context & Execution Planning
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Typed Scoped Contexts | Scoped propagation & lifetimes | `createContextKey<T>()`, `runInRequestScope()`, `createInvocationContext()` | `@valdevra/core` / `@valdevra/ai-core` | `PRODUCTION VERIFIED` |
| DAG Execution Planning | Dependency wave compilation | Topological waves in `createWorkflowEngine()` & `createGraphAgent()` | `@valdevra/server` / `@valdevra/ai-agents` | `PRODUCTION VERIFIED` |

### Group 10 — Retrieval & Isolated Execution
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Request & State Sandbox Isolation | Deep-cloned state & DI scope | `createScopedStateManager()`, child/scoped DI + captive-dep & transient disposal guards | `@valdevra/core` | `PRODUCTION VERIFIED` |
| Permission, Quotas & Rate Gates | Controlled capability invocation | `createCapabilityRegistry()` quotas, sliding-window `rateLimit`, hooks, timeouts & metrics | `@valdevra/core` | `PRODUCTION VERIFIED` |

### Group 11 — Testing & Observability
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Distributed Tracing & Metrics | W3C Traceparent & Prometheus | `createTracer()`, `createMetricsRegistry()`, p50/p95/p99, `toPrometheusText()` | `@valdevra/core` | `PRODUCTION VERIFIED` |
| SEO & WCAG 2.1 Accessibility Diagnostics | Schema.org JSON-LD, sitemap index, canonical normalization, quote-safe WCAG HTML & FocusTrap | `mergePageMetadata()`, `renderSeoHeadTags()`, `normalizeCanonicalUrl()`, `createOrganizationJsonLd()`, `createBreadcrumbJsonLd()`, `createArticleJsonLd()`, `createProductJsonLd()`, `generateSitemapXml()`, `generateSitemapIndexXml()`, `generateRobotsTxt()`, `auditSeoMetadata()`, `auditAccessibilityHtml()`, `createRovingTabindex()`, `createFocusTrap()` | `@valdevra/core/seo` | `PRODUCTION VERIFIED` |
| Unified Testing Engine & Integration Harnesses | Matchers, spies, fake clocks, snapshots, View DOM & HTTP test client | `expect()` (`.not`/`.resolves`/`.rejects`), `createTestSuite()` (`describe`/hooks/`.each`/timeouts), `createSpy()`/`spyOn()`, `createFakeClock()`, `createSnapshotStore()`, `createTestFixture()`, `renderTestView()`, `createTestHttpClient()` | `@valdevra/core/testing` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Conformance & Packaging Harness | Multi-target test verification | 11 workspace `.test.ts/.tsx` suites + `test:compatibility` + `pack:check` | Root / All | `PRODUCTION VERIFIED` |

### Group 12 — CLI & Developer Experience
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Zero-Dep CLI & AI Inspection | Project CLI & static AI/security scanner | `valdevra create\|dev\|start\|build\|inspect [all\|ai]\|deploy\|generate\|migrate\|doctor\|audit [universal\|a11y\|seo\|security]` | `@valdevra/cli` | `PRODUCTION VERIFIED` |
| Edge & Cloud Platform Deployers | Multi-target deploy compiler | `generateDeployBundle()`, `createDeploymentPlan()` (Cloudflare, Vercel, Deno, Fly, Docker) | `@valdevra/cli` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Studio Runtime & AI Inspector UI | Live Studio workbenches | `RuntimeInspectorPanel`, `AiAgentInspectorPanel`, `MultiTenancyCloudWorkbench`, `GraphqlRscWorkbench`, `NativeViewWorkbench`, `LayoutsSsgWorkbench`, `FormsCompilerWorkbench`, `StylesI18nSeoWorkbench`, `SecurityCacheWorkbench` | App / `@valdevra/react` | `PRODUCTION VERIFIED` |
| Full-Stack & AI Generators | Typed module/test codegen | Scaffolds for `form`, `i18n`, `view`, `resource`, `route` (`--layout`/`--action`/`--isr`/`--group`), `component`, `api`, `schema`, `middleware`, `plugin`, `graphql`, `rsc`, `agent`, `tool`, `workflow`, `eval`, `mcp-server` | `@valdevra/cli` | `PRODUCTION VERIFIED` |

### Group 13 — Ecosystem Interoperability
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Standard Schema & Adapter Subpaths | Bi-directional validator/adapter bridges | `StandardSchemaV1` (`~standard`) + `@valdevra/core/adapters` & `@valdevra/server/adapters` | `@valdevra/core` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| 11 Zero-Dep Workspace Packages | Strict ESM/CJS/.d.ts distribution | All 11 `@valdevra/*` packages (`1.0.0`), `0` external runtime deps, OIDC provenance pipeline | All | `PRODUCTION VERIFIED` |

### Group 14 — AI Models, Tools & Stateful Agents
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Model Registry & Provider Adapters | Multi-provider Web `fetch` adapters | `createModelRegistry()`, `createMockModel()`, OpenAI, Anthropic, Gemini, Ollama, `createModelRouter()` | `@valdevra/ai-core` / `@valdevra/ai-models` | `PRODUCTION VERIFIED` |
| Typed Tools, HITL & Executor | Schema-validated tools & approval gates | `defineTool()`, `createAgentTool()`, `createApprovalManager()`, `createToolExecutor()` | `@valdevra/ai-core` | `PRODUCTION VERIFIED` |
| Stateful Agents & Orchestration | Multi-turn loop, planners & workflows | `createLlmAgent()`, `createRunner()` checkpoint `resume()`, `PlanReActPlanner`, `Sequential`/`Parallel`/`Loop`/`Graph` | `@valdevra/ai-agents` | `PRODUCTION VERIFIED` |

### Group 15 — AI Memory, RAG & Interoperability Protocols
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Hybrid Memory & Vector RAG | BM25 + cosine memory + artifact bridge | `createMemoryService()`, `createInMemoryVectorStore()`, `createMemoryArtifactAccessor()`, memory tools | `@valdevra/ai-memory` | `PRODUCTION VERIFIED` |
| MCP, OpenAPI & A2A Protocols | JSON-RPC tool servers & agent cards | `createMcpServer()`/`Client`, `createOpenApiToolset()`, `createA2aServer()`/`createRemoteA2aAgent()` | `@valdevra/ai-protocols` | `PRODUCTION VERIFIED` |
| Live Server AI, MCP & A2A Endpoints | Node.js server coordinator & discovery | `createServerAiPlatform()`, `/api/valdevra/ai/run\|approve\|status\|mcp`, `/.well-known/agent.json`, `/api/valdevra/a2a` | `server.ts` / `aiServerRuntime.ts` | `PRODUCTION VERIFIED` |

### Group 16 — AI Observability, Safety Guardrails & Evaluations
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| W3C AI Spans & Event Inspector | Agent & tool call span tracing | `createAiObservabilityPlugin()`, `inspectAgentEvents()` | `@valdevra/ai-evals` | `PRODUCTION VERIFIED` |
| Composable Safety Guardrails | Input/output policy enforcement | `composeGuardrails()`, `createPromptInjectionGuardrail()`, `createPiiRedactionGuardrail()` | `@valdevra/ai-evals` | `PRODUCTION VERIFIED` |
| Trace Replay & Regression Evals | Deterministic offline replay & scoring | `createRecordingPlugin()`, `createReplayModelAdapter()`, `defineEvalDataset()`, `runAgentEvaluation()` | `@valdevra/ai-evals` | `PRODUCTION VERIFIED` |
