# Valdevra Web Framework Pro (VWF) — Capability Audit & Architecture Matrix

This document audits **Valdevra.js (`1.1.0`)** across **16 architectural groups** covering the core Web Framework Pro kernel, Edge/Node server primitives, React 18/19 bindings, CLI tooling, and the opt-in 6-package **Valdevra AI Platform** (`@valdevra/ai-*`). Every row tracks verified workspace implementation, automated `node:test` coverage, and `npm pack` / `NodeNext` `.d.ts` verification.

For user setup, package selection, and a first portable endpoint, see [Getting Started](./GETTING_STARTED.md). This document is evidence/status reporting, not a usage tutorial or independent certification.

**Current Phase 1 audit note (2026-12-18):** The `PRODUCTION VERIFIED` labels below are the repository's recorded evidence, not an independent release sign-off in this session. The local `release:dry-run` passed on Windows/Node.js 26, 20.20.2, and the exact declared minimums 20.19.0 and 22.12.0; Node.js 22.24.0 also passed the full local CI command sequence, including workspace/native-TypeScript tests, package checks, CLI checks, and production build. The Node 22.12 run exposed that native TypeScript stripping is not enabled by default at that version; the compatibility runner now uses the existing `tsx` dependency until native stripping defaults apply. Production server smoke tests on Node 20 and 22 confirmed built HTML, JavaScript assets, `/robots.txt`, `/sitemap.xml`, and OpenGraph imagery over loopback, without Vite development middleware, including 16 concurrent asset requests. Built-in static security, accessibility, and SEO audits currently score `100/100` with zero findings. A production-preview browser check also verified the homepage's first-focus skip link moves keyboard focus to the main landmark, but no full browser WCAG or assistive-technology suite was run. The new 34-category matrix records 30 categories with passing local behavior-suite evidence and four partial categories (accessibility, performance, deployment, and documentation); it is an evidence checkpoint, not external sign-off. These are local results, not GitHub-hosted Ubuntu CI evidence, and do not revalidate a hosted CI run or deployments to external providers. A source/documentation spot-check found stale core export counts and bundle measurements, which have been corrected in the package and summary docs. Keep blanket production-readiness claims provisional until the remaining evidence gates are complete.

## Status Definitions

**Documentation and accessibility follow-up (2026-12-19):** `npm run docs:check` validates local Markdown file targets and GitHub-style heading anchors, statically checks shell-example npm scripts/workspace package/local script references without executing commands, type-checks all fenced TypeScript/TSX examples against workspace sources, executes all `7` documented TypeScript/TSX walkthroughs (`README.md`, `docs/GETTING_STARTED.md` endpoint + `toBeAccessible()`, and `packages/{core,server,react,types}/README.md`), and runs a `12`-step live CLI tutorial walkthrough (`create` -> `generate resource` -> `generate view` -> `generate module` -> `format --check` -> `lint --json` -> `build --compile-only` -> `preview --smoke` -> `audit security --json` -> `upgrade --dry-run` -> `docs cli` -> `init`) in isolated temp workspaces (`54` Markdown files, `86` local links, `62` shell commands, `7` TS/TSX examples, `7` executed TS/TSX walkthroughs + `12`-step CLI tutorial, and `6/6` docs tests passing with zero failures). In addition to verified skip-link and tab keyboard behavior, `src/index.css` enforces baseline `:where(button, a, summary, [role="tab"], input, select, textarea):focus-visible` keyboard outlines across light and dark themes, `App` includes a `<nav aria-label="Footer navigation">` landmark, `TopBar` enforces single-row mobile disclosure navigation (`aria-expanded`, `Escape` restore focus), `aria-current="page"`, and `focus-visible` outlines, `OverviewView` announces clipboard copy status cleanly and enforces `focus-visible` outlines on its primary action controls, `StudioView` enforces `aria-pressed` on the theme toggle, `role="status"` execution completion announcements, and `scope="col"` on sandbox signals, and `BenchmarksView` (including JSON snapshot export), `CliView` (including `aria-invalid`/`aria-describedby` alert association on `#cli-app-name`), `ModulesView`, `RuntimeInspectorPanel`, `AiAgentInspectorPanel`, and `ProWorkbenches` enforce `aria-pressed`, `aria-current`, `focus-visible` indicators, table `scope="col"` / `aria-label` (including all 6 conditional tables inside `ModulesView`), decorative chart hiding (`aria-hidden`), permanently mounted `role="status"` announcements, and Arrow/Home/End keyboard navigation across all 27 modules; React SSR `auditAccessibilityHtml()` passes `100/100` (`0` issues) across all 21 rendered Studio views/workbenches, dark-mode `StudioView`, `AiExecutionInspector` error states, and all 13 non-initial `ModulesView` panel states, and `auditAccessibilityHtml()` enforces `A11Y_IFRAME_TITLE`, `A11Y_META_REFRESH`, `A11Y_NAV_LABEL`, `A11Y_DUPLICATE_MAIN`, `A11Y_NESTED_INTERACTIVE`, `A11Y_EMPTY_HEADING`, `A11Y_MARQUEE_BLINK`, `A11Y_ROLE_IMG_ALT`, and `A11Y_TABPANEL_LABEL`. Headless Chromium (`playwright-cli`) verified Overview, Studio, Modules, Benchmarks, CLI, skip-link `#main-content` focus, and `390x844` mobile drawer/`Escape` focus restoration with zero console errors or horizontal overflow; these checks do not replace screen-reader testing.

| Tier | Meaning |
| --- | --- |
| `NOT IMPLEMENTED` | Neither contracts nor implementation exist yet in VWF. |
| `PLANNED` | Scoped for a future VWF release; documented on the roadmap. |
| `PARTIALLY IMPLEMENTED` | Core contracts or adapters exist, with documented gaps remaining. |
| `IMPLEMENTED` | Complete strict TypeScript source exists across workspace exports. |
| `TESTED` | Covered by automated `node --test` / `tsx --test` assertions in workspace test suites. |
| `PRODUCTION VERIFIED` | Verified across `typecheck:strict`, `.d.ts` emit, browser bundle isolation, packed npm tarballs, and live server/UI checks. |

## Phase 60 — 36-category evidence checkpoint

This is a repository/source-and-test evidence checkpoint, not a third-party certification. `TESTED` means the cited local behavior suites pass; it does not imply live integration with every optional provider. `PARTIALLY IMPLEMENTED` identifies a material validation or production-evidence gap.

| # | Category | Implementation and behavior evidence | Status | Remaining validation |
|---:|---|---|---|---|
| 1 | Project foundation and governance | `package.json`, `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `.github/workflows/`, `VALDEVRA-DECISIONS/` (`ADR-013`–`ADR-055`); `workflows:check` (`6/6`) | `TESTED` | Enable GitHub Dependabot vulnerability alerts & automated security fixes (admin action) |
| 2 | Monorepo and package infrastructure | 11 zero-external-dep `@valdevra/*` workspaces (`1.1.0`), `scripts/{build-packages,verify-pack,check-declarations,bump-version}.mjs`, `test:compatibility`, `pack:check` | `TESTED` | Publish `1.1.0` to npm when authorized; run hosted Ubuntu CI matrix |
| 3 | Core SDK | `src/valdevra/{runtime,di,governance}.ts`, `packages/core` (`19` granular subpaths); `valdevra.test.ts` Pro Core SDK and cleanup-failure tests | `TESTED` | Hosted matrix and external application integration |
| 4 | Native runtime engine | `src/valdevra/runtime.ts`; runtime engine, lifecycle, startup rollback, `strictDi`, restartability, and request-scope tests | `TESTED` | Cross-platform hosted lifecycle run |
| 5 | Component system | `src/valdevra/view.ts`; `packages/core/src/core.test.ts` Phases 13 and 37 | `TESTED` | Browser assistive-technology and real-app hydration coverage |
| 6 | Rendering engine | `src/valdevra/view.ts`, `streaming.ts`; core rendering, stream-parity, and hydration tests | `TESTED` | Representative browser and production traffic validation |
| 7 | Reactivity and state engine | `src/valdevra/signals.ts`, `store.ts`, `ai/agents/session.ts`; root Signals/Store tests, core Phase 42, and Phase 60 prototype-safe state/namespace/session delta bounds | `TESTED` | Long-running workload and memory behavior |
| 8 | Compiler and transformation engine | `src/valdevra/compiler.ts`; exported `scanLexicalMask()` / `stripCommentsLexical()`, core Phases 15B, 23, 39 & 50 | `TESTED` | Large-project and adversarial-input resource testing |
| 9 | Build and bundling system | `vite.config.ts`, `scripts/build-server.mjs`, `src/valdevra/analyzer.ts`; lexical `analyzeBundle()` via `stripCommentsLexical()`, `test:compatibility`, `pack:check`, and Vite 8 `codeSplitting.groups` builds (`<= 471.89 kB`, zero `> 500 kB` warnings) | `TESTED` | Hosted builds on the exact-minimum matrix |
| 10 | Routing and navigation | `src/valdevra/router.ts`; root Router, core Phases 35 & 60 (`NaN` prefetch/trace bounds, `__proto__` metadata stripping, chunked `maxBodyBytes` `413` caps, `\u2028`/`\u2029`/`</script>` HTML escaping), server Phase 14 | `TESTED` | Browser history and navigation accessibility across the Studio |
| 11 | Server and HTTP infrastructure | `src/valdevra/edgeHttp.ts`, `middleware.ts`, `ssr.ts`, `tenancy.ts`, `server.ts`; streamed `parseRequestBody()` chunk caps, prototype-safe `mountEndpoints()` params/query/headers, fail-closed `trustProxy` tenant/CSRF checks, cookie/CORS/SSE CRLF guards, multi-tag `304` stripping `content-length`, server workspace suite, and production loopback smoke | `TESTED` | Hosted Linux startup and deployment runtime |
| 12 | SSR, static generation and hydration | `src/valdevra/ssr.ts`, `staticRender.ts`, `streaming.ts`, `rsc.ts`; `$`-safe island marker swaps, balanced `</template>` breakout escaping, `timeoutMs`/`AbortSignal`/`maxChunkTraces` & `\u2028`/`\u2029` SSR serialization, cycle/depth-bounded RSC Flight streaming (`MAX_RSC_DEPTH=64`), prototype-safe query/param extraction, finite ISR bounds & `304` parity, root SSR, and server Phases 13–14 & 57–58 | `TESTED` | Real application rendering and sustained streaming |
| 13 | Data loading and server actions | `src/valdevra/data.ts`; root & core Phases 36 & 60 (`NaN` SafeWire/CSRF bounds, `WIRE_DECODE_ERROR` `$Bytes`, `consumeDeferredStream` `maxBufferBytes` + orphaned `done` cleanup, chunked action `maxBodyBytes` `413` enforcement) | `TESTED` | External application and production session integration |
| 14 | API framework | `src/valdevra/openapi.ts`, `graphql.ts`, `edgeHttp.ts`; root OpenAPI/SDK, server Phases 24 & 55 (`createDataLoader()` finite `maxBatchSize`, `parseGraphqlDocument()` depth `64` cap, `ENUM` `__schema` introspection, cyclic `projectPlainObject()` / `JSON` scalar guards, HTTP `400` non-object `variables` rejection, and sanitized `generateTypeScriptClient()` method identifiers/params/templates) | `TESTED` | Deployed API interoperability with external clients |
| 15 | Forms and validation | `src/valdevra/form.ts`, `validator.ts`; core Phases 15A, 38A, and 38B | `TESTED` | Browser/assistive-technology form workflows |
| 16 | Database infrastructure | `src/valdevra/repository.ts`, `src/valdevra/cli.ts`; Phase 59 SQL `LIKE` `%`/`_`/`\` escaping (`ESCAPE '\\'`), pre-read identifier checks, non-finite migration `steps` guard, clamped pool/retry/replica/health timers (`<= 2^31-1 ms`), `DatabaseRegistry` prototype guard, and `UnitOfWork` commit/rollback locking alongside server pool/retry/replica tests and hardened `valdevra migrate` | `TESTED` | Live supported-driver/database integration matrix |
| 17 | Authentication and authorization | `src/valdevra/auth.ts`; Phase 59 finite JWT/PBKDF2/lockout/TOTP/OTT/session/OAuth2 bounds, recursive prototype sanitization of decoded JWT/JWKS/OIDC/session payloads, finite `exp`/`nbf` ID-token checks, and finite positive `createApiKeyStore().issue()` expiry checks alongside root JWT/RBAC and server MFA/session/OAuth tests | `TESTED` | Live identity-provider integration and deployment configuration |
| 18 | Security engine | `src/valdevra/security.ts`, `src/valdevra/cli.ts`, `src/valdevra/ai/protocols/{security,mcp,a2a}.ts`, `ai/{agents/runner,evals/guardrails}.ts`; Phases 59–60 protocol/runner timer overflow clamp (`<= 2^31-1 ms`), bounded MCP/A2A `maxBodyBytes`, concurrent A2A `taskId` guard, `!exposeErrors` redaction, cyclic/depth-safe PII redaction, and `NaN` length-limit hardening alongside security boundary tests, lexical `valdevra audit security`/`lint` (`ADR-045`), and workflow checks | `TESTED` | Independent security review, hosted security-gate evidence, and GitHub Dependabot alerts |
| 19 | Caching engine | `src/valdevra/store.ts`, `adapters.ts`, `edgeHttp.ts`, `ssr.ts`, `staticRender.ts`; core Phases 34 & 60 and server/root cache/ISR Phases 34 & 57–60 (`NaN`/`Infinity` LRU/TTL/SWR & Redis `EX` bounds, prototype-safe namespaces/tags/registries, clamped `checkCacheHealth` `Infinity` timers, `RenderCache` CR/LF + multi-tag `304`, `inspect(NaN)` & comma `If-None-Match` `304` parity) | `TESTED` | Live Redis/distributed backend and sustained concurrency |
| 20 | Styling and asset system | `src/valdevra/styles.ts`; core Phases 16A and 40A, production Vite build | `TESTED` | Browser visual regression and broader asset-host integration |
| 21 | Internationalization | `src/valdevra/i18n.ts`; core Phases 16B and 40B | `TESTED` | End-to-end locale-switching and screen-reader review |
| 22 | SEO and metadata | `src/valdevra/seoA11y.ts`, `src/valdevra/testing.ts`, `scripts/test-production-server.mjs`; core Phases 16C, 40C, 45 & 46 (`expect().toHaveValidSeo()`, JSON-LD/OG/Twitter guards) | `TESTED` | Crawl/deployment verification on canonical production URLs |
| 23 | Real-time infrastructure | `src/valdevra/realtime.ts`, `streaming.ts`; root message-schema and server Phases 28, 56 & 58 (finite hub/client limits, `{ highWaterMark: 0 }` SSE `pull()` backpressure & bounded queue eviction, rate-limit `NaN` guards, array-frame rejection, safe heartbeat sweeps) | `TESTED` | Multi-process/live WebSocket deployment verification |
| 24 | Background jobs and workers | `src/valdevra/jobs.ts`, `workflow.ts`; root job/DAG and server Phases 25, 54 & 56 (finite concurrency/retry/retention/polling bounds, valid scheduler intervals/`Date` ticks, `ctx.stop()`, `runBranch()` failure checkpoints) | `TESTED` | Durable external queue/worker and restart recovery |
| 25 | Storage infrastructure | `src/valdevra/storage.ts`, `artifacts.ts`, `cloudArtifacts.ts`, `tenancy.ts`; server Phases 33, 56 & 57 storage tests (`NaN` `chunkSizeBytes`/list/quota/TTL guards, prototype-safe `customMetadata`, multi-tag `304` downloads, SigV4 CRLF/presign guards, and `%2e`/`%2f`/`%5c` key traversal guards) | `TESTED` | Live S3/GCS credentials, provider operations, and failure recovery |
| 26 | Plugin and extension system | `src/valdevra/{runtime,di,governance,ai/toolExecutor}.ts`; root plugin ordering/permission/rollback tests and core/ai-core Phase 55 (`NaN`/zero concurrency quota normalization) | `TESTED` | Third-party plugin compatibility and untrusted plugin threat testing |
| 27 | Configuration and environment system | `src/valdevra/config.ts`, `env.ts`; core Phase 31 and CLI environment scan tests | `TESTED` | Hosted secret/configuration integration |
| 28 | Observability and diagnostics | `src/valdevra/telemetry.ts`, `audit.ts`; root telemetry, core Phases 27 & 60 (`NaN` maxTraces/samples, prototype-safe attributes/events, Prometheus CR/LF label escaping, `Infinity` health-check timer clamp) | `TESTED` | Live exporter/backend interoperability and operational dashboards |
| 29 | Command-line interface | `packages/cli/src/cli.test.ts` (`16/16`), `src/valdevra/{cli,codegen}.ts`; uniform fail-closed `parseArgs` & option validation across all CLI commands, `--target node` alias parity, offline missing-package hints, 18 `generate` kinds, lexical `lint`/`audit --strict`, `test`, `typecheck`, hardened `migrate` & `preview`, `analyze`, `doctor` | `TESTED` | Hosted Windows/Linux command matrix and user-install smoke |
| 30 | Development server and HMR | `src/valdevra/cli.ts`, `compiler.ts`; CLI/core Phase 23 watch and SSE tests | `TESTED` | Hosted filesystem behavior and interactive browser recovery |
| 31 | Testing infrastructure | `src/valdevra/testing.ts`, `testRunner.ts`, `src/valdevra/cli.ts`; core Phases 30, 44, 45 & 50 (`toBeAccessible()`, `toHaveValidSeo()`, nested `valdevra test` execution isolation) | `TESTED` | External consumer testing at scale |
| 32 | TypeScript and developer experience | `packages/*/tsconfig.json`, `scripts/check-declarations.mjs`, `valdevra typecheck --project --json`, shared ancestor `findAncestorFile()` (`tsc`/`tsx`), offline scaffold `npm install` hints (`ADR-047`/`ADR-048`); strict type, declaration, browser bundle, and packed-consumer checks | `TESTED` | Hosted exact-version matrix completion |
| 33 | Accessibility | `src/valdevra/seoA11y.ts`, `src/valdevra/testing.ts`, `src/index.css`, Studio views & `ProWorkbenches`; WCAG 2.1 contrast/structural/ARIA rules, `expect().toBeAccessible()`, SSR `100/100` across 21 views, dark/error states & 13 non-initial `ModulesView` states, headless Chromium desktop/mobile verification | `PARTIALLY IMPLEMENTED` | Screen-reader/assistive-technology testing and automated AXE sweeps across all modals |
| 34 | Performance engineering | `src/valdevra/benchmarks.ts`, `BenchmarksView.tsx`, `scripts/benchmark-{baseline,production-http}.mjs`, `docs/PERFORMANCE.md`; 27-bundle ESM size/gzip budgets, `500,000 B` entry ceiling, `valdevra bench --filter --budget-ms`, loopback HTTP + RSS samples | `PARTIALLY IMPLEMENTED` | Persistent database load, multi-hour soak endurance, and production SLA targets |
| 35 | Deployment and production operations | `src/valdevra/deployers.ts`, `config.ts`, `edgeHttp.ts`, `cli.ts`, `server.ts`, `scripts/{start-server,test-production-server}.mjs`; `node:22.18-alpine` Dockerfile with `npm prune --omit=dev`, `.env*`-safe `.dockerignore`, drain-aware `/livez`/`/readyz`/`503`, RFC 9110 `preview` (`If-None-Match` `304`, 4 security headers verified in `--smoke`), loopback smoke, and clean `SIGTERM` shutdown | `PARTIALLY IMPLEMENTED` | Hosted CI evidence and authorized external-provider deployment |
| 36 | Documentation and developer ecosystem | `README.md`, `docs/`, package READMEs; tarball, CLI scaffold, declaration checks, `npm run docs:check` link/anchor, shell-ref, fenced TS/TSX type check, 7 executed TS/TSX walkthroughs, and 12-step CLI tutorial execution | `PARTIALLY IMPLEMENTED` | External consumer feedback and published npm registry verification |

### Prioritized outstanding gates

1. Complete broad browser keyboard/screen-reader testing and automated browser accessibility checks beyond the verified homepage skip-link and tab-navigation paths.
2. Measure representative HTTP load, memory/resource ceilings, and endurance without claiming an SLA until targets and workloads are defined.
3. Let the updated Node 20/22 minimum-and-current CI matrix run on GitHub; local Windows results do not establish hosted Ubuntu behavior.
4. Verify optional database, identity, cache, storage, and deployment-provider integrations with authorized test infrastructure; no credentials or deployment authorization were available in this audit.
5. Finish reproducible user walkthroughs and gather external consumer evidence; local Markdown links, shell command references, and fenced TypeScript/TSX examples now have automated static checks.
6. Enable GitHub Dependabot vulnerability alerts and automated security fixes; both were disabled on the live repository, and the available account could not change repository security settings.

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
| React Server Components (Flight Wire) | Chunked server/client wire trees and bounded actions | `renderRscFlightStream()`, `defineClientReference()`, `ValdevraRscOutlet`, `callRscAction()`, `createRscHandler()` origin checks and streamed body limit | `@valdevra/server` / `@valdevra/react` | `PRODUCTION VERIFIED` |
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
| SEO & WCAG 2.1 Accessibility Diagnostics | Schema.org JSON-LD (`SEO_INVALID_JSON_LD`, array JSON-LD), OG/Twitter URL guards (`SEO_INVALID_OG_IMAGE`, `SEO_INVALID_OG_URL`, `SEO_INVALID_TWITTER_IMAGE`), sitemap index, canonical normalization, quote-safe WCAG HTML (`dialog`/`table`/`th`/`iframe`/`meta-refresh`/multi-`nav`/duplicate-`main`/nested-interactive/empty-heading/`marquee`/`role="img"`/`tabpanel`), & FocusTrap | `mergePageMetadata()`, `renderSeoHeadTags()`, `extractSeoMetadataFromHtml()`, `normalizeCanonicalUrl()`, `createOrganizationJsonLd()`, `createBreadcrumbJsonLd()`, `createArticleJsonLd()`, `createProductJsonLd()`, `generateSitemapXml()`, `generateSitemapIndexXml()`, `generateRobotsTxt()`, `auditSeoMetadata()`, `auditAccessibilityHtml()`, `createRovingTabindex()`, `createFocusTrap()` | `@valdevra/core/seo` | `TESTED` |
| Unified Testing Engine & Integration Harnesses | Matchers (`toBeAccessible()`, `toHaveValidSeo()`), spies, fake clocks, snapshots, View DOM & HTTP test client | `expect()` (`.not`/`.resolves`/`.rejects`/`.toBeAccessible()`/`.toHaveValidSeo()`), `createTestSuite()` (`describe`/hooks/`.each`/timeouts), `createSpy()`/`spyOn()`, `createFakeClock()`, `createSnapshotStore()`, `createTestFixture()`, `renderTestView()`, `createTestHttpClient()` | `@valdevra/core/testing` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Conformance & Packaging Harness | Multi-target test verification | 11 workspace `.test.ts/.tsx` suites + `test:compatibility` + `pack:check` | Root / All | `PRODUCTION VERIFIED` |

**Accessibility verification limit:** the built-in HTML audit (`100/100` across all 21 Studio views/workbenches, dark-mode `StudioView`, `AiExecutionInspector` error states, and 13 non-initial `ModulesView` states, enforcing `A11Y_DIALOG_NAME`, `A11Y_TABLE_NAME`, `A11Y_TH_SCOPE`, `A11Y_IFRAME_TITLE`, `A11Y_META_REFRESH`, `A11Y_NAV_LABEL`, `A11Y_DUPLICATE_MAIN`, `A11Y_NESTED_INTERACTIVE`, `A11Y_EMPTY_HEADING`, `A11Y_MARQUEE_BLINK`, `A11Y_ROLE_IMG_ALT`, and `A11Y_TABPANEL_LABEL`), homepage skip-link path (`#main-content`), `CliView` `#cli-app-name` invalid-input association (`aria-invalid`/`aria-describedby`), headless Chromium verification of desktop Overview/Studio/Modules (`31/31` Pro Audit + `/ws/channels`)/Benchmarks/CLI and `390x844` mobile drawer (`Escape` restore focus, zero overflow), production-preview keyboard paths for tested tablists, and accessible data-table/live-region semantics across the Studio views pass. This does not certify WCAG conformance across the Studio or replace screen-reader testing.

### Group 12 — CLI & Developer Experience
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Zero-Dep CLI, Bundle Analysis & Static Audits | Project CLI, formatter, upgrader, docs lookup & scanner | `valdevra create\|init\|dev\|start\|preview\|build\|format\|lint\|analyze\|inspect [all\|ai\|env\|deps]\|deploy\|generate\|migrate\|upgrade\|docs\|cache\|bench\|doctor\|audit [universal\|a11y\|seo\|security] [--strict]` | `@valdevra/cli` | `PRODUCTION VERIFIED` |
| Edge & Cloud Platform Deployers | Multi-target deploy compiler | `generateDeployBundle()`, `createDeploymentPlan()` (Cloudflare, Vercel, Deno, Fly, Docker; `.env*`-isolated `.dockerignore`, `SIGTERM` drain, & sanitized `--health-path`) | `@valdevra/cli` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| Studio Runtime & AI Inspector UI | Live Studio workbenches | `RuntimeInspectorPanel`, `AiAgentInspectorPanel`, `MultiTenancyCloudWorkbench`, `GraphqlRscWorkbench`, `NativeViewWorkbench`, `LayoutsSsgWorkbench`, `FormsCompilerWorkbench`, `StylesI18nSeoWorkbench`, `SecurityCacheWorkbench` | App / `@valdevra/react` | `PRODUCTION VERIFIED` |
| Full-Stack & AI Generators | Typed module/test codegen | Scaffolds (`18` kinds) for `module`, `form`, `i18n`, `view`, `resource`, `route` (`--layout`/`--action`/`--isr`/`--group`), `component`, `api`, `schema`, `middleware`, `plugin`, `graphql`, `rsc`, `agent`, `tool`, `workflow`, `eval`, `mcp-server` | `@valdevra/cli` | `PRODUCTION VERIFIED` |

### Group 13 — Ecosystem Interoperability
| Capability | Pattern | VWF Implementation | Package | Status |
| --- | --- | --- | --- | --- |
| Standard Schema & Adapter Subpaths | Bi-directional validator/adapter bridges | `StandardSchemaV1` (`~standard`) + `@valdevra/core/adapters` & `@valdevra/server/adapters` | `@valdevra/core` / `@valdevra/server` | `PRODUCTION VERIFIED` |
| 11 Zero-Dep Workspace Packages | Strict ESM/CJS/.d.ts distribution | All 11 `@valdevra/*` packages (`1.1.0`), `0` external runtime deps, OIDC provenance pipeline | All | `PRODUCTION VERIFIED` |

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
