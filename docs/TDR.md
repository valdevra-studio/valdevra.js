# Technical Decision Records (TDR)

## TDR-001: Zero-Dependency Portable Core & Strict Platform Separation

- **Context**: Full-stack React apps run across Node.js servers, browser bundles, and Web Fetch edge workers. Mixing `node:*` APIs or `react-dom/server` into shared imports breaks browser bundling and lightweight server tests.
- **Decision**: Keep `@valdevra/core` (`packages/core`) at `0` runtime dependencies with zero `react`, `react-dom`, or `node:*` imports. Isolate React UI hooks into `@valdevra/react` (`peerDependencies`), React SSR into `@valdevra/react/server`, and HTTP/SQL/Auth/CLI into `@valdevra/server` and `@valdevra/cli`.
- **Consequences**: Full `@valdevra/core` barrel bundles to 165.07 KB minified (169,032 B, 0 deps) for browser/edge, while granular subpath imports (`@valdevra/core/signals` at 5.03 KB, `@valdevra/core/di` at 2.57 KB, `@valdevra/core/validator` at 11.82 KB, `@valdevra/core/view` at 14.19 KB, `@valdevra/core/form` at 18.58 KB) isolate payloads via shared ESM code-splitting (`chunks/*`) and pass isolated `esbuild --platform=browser` checks in CI.

## TDR-002: Adapter-First Ecosystem Integration & Standard Schema v1

- **Context**: Framework lock-in to a single ORM, validator, logger, or cache library creates friction across existing npm codebases.
- **Decision**: Own stable contract interfaces (`ValdevraLoggerAdapter`, `ValidationAdapter`, `CacheAdapter`, `DatabaseDriverAdapter`, `AuthProviderAdapter`, `HttpServerAdapter`, `TestRunnerAdapter`) in `@valdevra/core` (`adapters.ts`), implement Standard Schema v1 (`~standard`) bi-directionally, and provide structural bridges for Pino, Winston, Zod/Valibot, Redis (`ioredis`/`node-redis`), and SQL pools (`pg`/SQLite).
- **Consequences**: Applications can adopt built-in primitives or drop in mature npm ecosystem libraries without rewriting core contracts.

## TDR-003: Standard SemVer Dependencies & Monorepo Packaging

- **Context**: Both pnpm workspaces and npm/bun consumers must install and verify published `@valdevra/*` packages cleanly without `workspace:*` protocol leakage.
- **Decision**: Publish all 11 packages (`@valdevra/types`, `@valdevra/core`, `@valdevra/ai-core`, `@valdevra/ai-models`, `@valdevra/ai-agents`, `@valdevra/ai-memory`, `@valdevra/ai-protocols`, `@valdevra/ai-evals`, `@valdevra/react`, `@valdevra/server`, `@valdevra/cli`) under unified `1.0.0` versioning with standard `^1.0.0` peer ranges, `exports` maps, sourcemaps, and `.d.ts` trees verified via `npm pack` + strict `NodeNext` (`skipLibCheck: false`) consumer checks (`scripts/verify-pack.mjs`).
- **Consequences**: Published tarballs install identically across npm, pnpm, Yarn, and Bun without monorepo tooling coupling.

## TDR-004: Tear-Free React 18/19 Reactive Subscriptions

- **Context**: Subscribing to external mutable stores via `useEffect` risks tearing under concurrent React rendering and leaks stale state across SSR boundaries.
- **Decision**: Implement `useSignal`, `useComputed`, and `useStore` over `React.useSyncExternalStore` with deterministic initial snapshots for SSR/hydration (`@valdevra/react`). Keep AI inspector contracts (`useAiAgentRun`, `AiExecutionInspector`) structural in `@valdevra/react` so zero AI runtime weight is forced onto plain web apps.
- **Consequences**: React 18 and 19 concurrent renders observe consistent state without extra framework wrapper components or bundle bloat.

## TDR-005: Opt-In Modular AI Platform Over Zero-Dep Web Fetch & Governance Primitives

- **Context**: Modern full-stack applications frequently combine reactive web APIs with multi-provider LLM agents, HITL tool approvals, RAG memory, MCP/A2A protocols, and regression evaluations—yet coupling heavy provider SDKs directly into core bundles breaks lightweight Edge workers and browser apps.
- **Decision**: Isolate AI capabilities into 6 modular, browser/edge-safe, zero-dependency `@valdevra/ai-*` packages (`ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals`) built directly atop `@valdevra/core` (`v.*`, `createAuditLog`, `createCapabilityRegistry`, `createSecretManager`, `createTracer`) and native Web `fetch`.
- **Consequences**: Web-only apps pay zero bytes for AI features, while AI applications gain full-stack model routing, HITL checkpoints, hybrid memory, MCP/A2A interoperability, guardrails, and replay evaluations with zero external dependency trees.

## TDR-006: Zero-Dependency Multi-Tenancy, Web Crypto S3/GCS Backends & Edge Deployers

- **Context**: Production SaaS deployments require request-scoped tenant isolation, external object storage (AWS S3, Cloudflare R2, Google Cloud Storage), and turnkey edge/container deployment manifests without pulling heavyweight cloud SDK dependency trees into edge bundles.
- **Decision**: Implement request resolution (`header`/`subdomain`/`path`/`query`), sliding-window quotas, and `scopeWhereByTenant` SQL/key isolation in `tenancy.ts`; implement AWS SigV4 signing (`signAwsV4Request`, `createAwsV4PresignedUrl`) and S3/GCS REST backends directly over `globalThis.crypto.subtle` and `fetch()` in `cloudArtifacts.ts`; and compile target-ready manifests for Cloudflare Workers, Vercel Edge, Deno Deploy, Fly.io, and Docker in `deployers.ts` + `valdevra deploy`.
- **Consequences**: Edge workers and Node servers run identical multi-tenant isolation and external S3/GCS object storage with zero external dependencies and deterministic deployment targets.

## TDR-007: Zero-Dependency GraphQL API Engine & RSC Flight Wire Protocol

- **Context**: Full-stack TypeScript frameworks often force heavyweight parser dependencies (`graphql-js`, `dataloader`) or bundler-coupled Flight runtimes that fail browser isolation and Edge Worker cold-start budgets.
- **Decision**: Implement a self-contained recursive-descent GraphQL lexer/parser, SDL compiler, depth/complexity guardrails, `__schema` introspection, and microtask `createDataLoader()` inside `@valdevra/server` (`graphql.ts`), alongside a Web Stream `text/x-component` RSC Flight compiler (`rsc.ts`) and browser-safe client reconstructor + Server Action caller (`ValdevraRscOutlet` in `rscClient.tsx` / `@valdevra/react`).
- **Consequences**: Both REST/OpenAPI, GraphQL + DataLoader, and chunked React Server Components run natively across Edge Workers, Node.js, and React 19 with zero external runtime dependencies.

## TDR-008: Zero-Dependency Native Component & Fine-Grained Rendering Engine

- **Context**: Master architectural principle 2.2 requires Valdevra.js to own its own component model and rendering engine rather than relying architecturally on React or an external VDOM library, while preserving optional React interoperability (`@valdevra/react`).
- **Decision**: Implement the Valdevra Native Component System and Independent Rendering Engine inside `@valdevra/core` (`src/valdevra/view.ts`) over `@valdevra/core`'s own `signal`/`effect` graph and `v.*` prop validation, with injectable `DomDocumentAdapter` contracts, surgical O(1) `TextNode` and attribute mutation via `mountView()`, selective `hydrateIslands()`, native XSS-escaped `renderViewToString()`, full page `renderValdevraPage()`, and progressive `<template>`-swapping `renderViewToStream()`.
- **Consequences**: Standalone Valdevra apps run both server SSR and interactive browser DOM updates with zero React or VDOM dependency while keeping `@valdevra/react` cleanly optional.

## TDR-009: Nested Layouts, File-Route Groups, Route Actions, SSG & Single-Flight ISR

- **Context**: Complex full-stack applications need route group isolation `(marketing)` / `(auth)`, optional URL segments `[[version]]`, nested layouts with parallel ancestor/leaf loaders, validated route mutations (`submitAction`), superseded-navigation cancellation (`AbortController`), static pre-rendering (`buildStaticSite()`), and stale-while-revalidate caching (`createIsrEngine()`) across Edge Workers and Node.js without introducing heavy framework router dependencies.
- **Decision**: Upgrade `src/valdevra/router.ts` with zero-dependency backtracking matchers, group stripping, parallel chain loaders, `errorBoundary` recovery, `submitAction()` revalidation, `prefetch()` TTL caching, and `compileFileRoutes()`. Implement `src/valdevra/staticRender.ts` (`defineStaticRoute`, `buildStaticSite`, `createIsrEngine`) over Web Fetch / `computeWeakEtag()` and `renderViewToString()` with single-flight coalesced background revalidation and structural adapter wiring into `createFetchHandler({ isr })`.
- **Consequences**: Both client/router navigation and Edge/Node static/ISR delivery share unified route definitions, ETag 304 support, fail-closed auth bypasses, and on-demand path/tag revalidation.

## TDR-010: Browser/Edge-Portable Reactive Form Engine & Standalone Compiler Pipeline

- **Context**: Applications building multi-step forms, dynamic arrays, file uploads, and independent Valdevra modules need signal-driven form validation and a native template/chunk compiler without adding `react-hook-form`, `zod`, or heavyweight AST parser dependencies inside `@valdevra/core`.
- **Decision**: Implement `createForm()` inside `src/valdevra/form.ts` (`@valdevra/core`) over `signal`/`computed`/`batch`, `StandardSchemaV1`/built-in `v.*` validation, `AbortController`-cancellable debounced async validators, prototype-safe nested dot/bracket paths, stable-key `fieldArray()` operations, MIME/byte file validation, ARIA attribute generation (`getA11yProps`), and progressive `formProps` / `router.submitAction()`. Implement `src/valdevra/compiler.ts` (`@valdevra/core` and `@valdevra/server`) with `<vwf-template>` lowering to `h()`, `/*#__PURE__*/` static hoisting, client-target `'use server'` & `node:*` stripping, branch/constant folding, Source Map v3 Base64 VLQ emission, incremental `createCompilerCache()`, cycle detection, and `compileValdevraProject()` chunk manifest/DCE generation wired into `valdevra build` and `valdevra generate form`.
- **Consequences**: Reactive forms and Valdevra module/template transforms run identically across Node.js, Edge Workers, CLI builds, and browsers with zero external runtime dependencies.

## TDR-011: Browser/Edge-Portable Scoped CSS, Reactive i18n, SEO & WCAG Accessibility Diagnostics

- **Context**: Production web applications need deterministic component CSS isolation, hashed asset manifests, reactive plural/RTL internationalization, structured SEO metadata/sitemaps, and WCAG HTML/ARIA verification without importing heavy Node-only PostCSS plugins or third-party i18n/SEO libraries into client or edge bundles.
- **Decision**: Implement `scopeCss()`, `compileCssModule()`, `extractCriticalCss()`, `orderStyleLayers()`, and `buildAssetManifest()` inside `@valdevra/core` (`src/valdevra/styles.ts`) over pure string tokenization and `TextEncoder` FNV-1a hashing. Implement signal-driven `createI18n()` (`Intl.PluralRules`, `Intl.NumberFormat`, `Intl.DateTimeFormat`, `Intl.RelativeTimeFormat`), request locale negotiation (`detectLocaleFromRequest`), RTL direction signals, and catalog completeness audits inside `src/valdevra/i18n.ts`. Implement XSS-escaped JSON-LD builders, `renderSeoHeadTags()`, `generateSitemapXml()`, `generateRobotsTxt()`, `auditSeoMetadata()`, `auditAccessibilityHtml()`, and `createRovingTabindex()` inside `src/valdevra/seoA11y.ts`, wired across `@valdevra/core`, `@valdevra/server`, `valdevra build|generate i18n|audit [a11y|seo]`, `/api/valdevra/{styles,i18n,seo,a11y}`, `/robots.txt`, `/sitemap.xml`, and `StylesI18nSeoWorkbench`.
- **Consequences**: Style scoping, hashed asset resolution, reactive multi-locale rendering, sitemap generation, and accessibility checks operate identically across Node.js, Edge Workers, CLI pipelines, and browsers with zero external dependencies.

## TDR-012: Zero-Dependency Security Engine, Auth Hardening, Bounded Tag Cache & Proxy Reactivity

- **Context**: Enterprise full-stack applications require defense-in-depth protections (SSRF URL blocking, traversal-safe path joining, magic-byte file spoofing detection, HTML subset sanitization, nonce CSP generation, PBKDF2 password hashing, account brute-force lockout, and JWT revocation/rotation), bounded tag-indexed LRU caching, idempotent seed execution, and ergonomic deep proxy reactivity without compromising `@valdevra/core`'s zero-dependency browser/edge footprint.
- **Decision**: Implement `security.ts` inside `@valdevra/core` over Web Crypto (`getRandomValues`) and URL/IP/magic-byte parsers (`generateCspNonce`, `buildCspHeader`, `resolveSafePath`, `validateOutboundUrl`, `createSafeFetch`, `validateUploadFile`, `sanitizeHtmlSubset`, `auditSecurityConfig`); extend `auth.ts` with `jti` auto-issuance, `revokeToken`, `rotateToken`, `createPasswordHasher()` (`PBKDF2` SHA-256), and `createAccountLockoutManager()`; add bounded LRU `createTagCache()` (`store.ts`), `createSeedRunner()` (`repository.ts`), and `reactive()`/`watch()`/`nextTick()`/`createAsyncResource()`/`onReactiveTrace()` (`signals.ts`), wired into `valdevra audit security`, `/api/valdevra/{security,cache}`, and `SecurityCacheWorkbench`.
- **Consequences**: Full-stack applications run strict security guards, token rotation, bounded tag caching, and cancellable async resources across Node.js, Edge Workers, and browsers with zero external dependencies.

## TDR-013: Granular `@valdevra/core/*` Subpath Exports & Complete `@valdevra/types` Parity

- **Context**: As Phases 13–17 expanded `@valdevra/core` with native view rendering, forms, the standalone compiler, CSS scoping, i18n, SEO/A11y, and the security engine, the monolithic root barrel grew to 165.07 KB minified (169,032 B), forcing lightweight browser islands or edge handlers that only needed `signal` or `v.*` to load unrelated compiler and audit subsystems. Simultaneously, `@valdevra/types` lacked re-exports for `styles`, `i18n`, `seoA11y`, `security`, `signals`, `validator`, `store`, `config`, `env`, `jobs`, and `realtime`, and held stale nested `LICENSE` artifacts under `packages/types/packages/`.
- **Decision**: Expose 16 granular ESM subpath exports in `@valdevra/core` (`.`, `./adapters`, `./signals`, `./validator`, `./di`, `./runtime`, `./store`, `./telemetry`, `./governance`, `./view`, `./form`, `./compiler`, `./styles`, `./i18n`, `./seo`, `./security`), built with esbuild `splitting: true` (`chunks/[name]-[hash]`) so all subpaths share a single reactive signal graph (`activeSubscriber` / `signalRegistry`) without code or state duplication. Remove stale `packages/types/packages/` artifacts and complete `@valdevra/types` contract coverage across all core and server subsystems (see `VALDEVRA-DECISIONS/ADR-013-core-subpath-modularity.md`).
- **Consequences**: Browser and edge consumers importing targeted subpaths cut minified bundle footprint by 75.2%–98.4% (`2.57 KB`–`40.94 KB`) with 0 external dependencies, while full root imports remain 100% backward-compatible and verified via `npm run pack:check`.

## TDR-014: Decoupled `@valdevra/cli`, Distinct Tooling Commands & 10-Suite Benchmarks

- **Context**: `@valdevra/cli` previously bundled internal `@valdevra/server` modules independently into both `dist/index.js` and `dist/bin.js` (`338,089 B` gzipped / `1,519,688 B` unpacked), aliased `valdevra lint` to `valdevra typecheck`, lacked `preview` and `cache` management commands, and measured only 5 benchmark suites without memory snapshots.
- **Decision**: Declare `@valdevra/server` (`^1.0.0`) alongside `@valdevra/core` in `packages/cli/package.json` `peerDependencies` and build `index.ts` + `bin.ts` using esbuild `splitting: true` externalizing `@valdevra/core`, `@valdevra/server`, and `node:*`. Implement dedicated architectural/security source diagnostics in `valdevra lint` (`lintValdevraProject`), static/dist asset serving with ETag `304` and traversal protection in `valdevra preview`, `.valdevra` storage inspection/pruning in `valdevra cache`, and `valdevra bench` backed by an expanded 10-suite browser/Node-portable benchmark runner (`signals-propagation`, `signals-batch`, `router-match`, `schema-parse`, `middleware-pipeline`, `view-ssr`, `compiler-transform`, `compiler-cache`, `tag-cache-lru`, `isr-engine-hit`) + `captureBenchmarkSnapshot()` (`VALDEVRA-DECISIONS/ADR-014-cli-decoupling-and-commands.md`).
- **Consequences**: Shrinks `@valdevra/cli` tarball weight by 77.1% gzipped (`338,089 B` → `77,297 B`) and 77.0% unpacked (`1,519,688 B` → `349,239 B`) with zero code duplication across CLI entrypoints, while exercising real lint, preview, cache, and full-subsystem benchmark workflows across CLI and Studio UI.

## TDR-015: Epoch-Fenced Cache Invalidation, Realtime Backpressure & Transactional SQL Rollback

- **Context**: Concurrent `revalidatePath`/`revalidateTag` or `TagCache` invalidations during in-flight async regeneration risked stale write-backs; offline WebSocket `pendingQueue` and `seenEventIds` lacked bounded caps; `createMigrationRunner` lacked SQL `rollbackOn(driver)`; and `valdevra migrate up` ignored applied checksum drift (`VALDEVRA-DECISIONS/ADR-015-resilience-and-concurrency-fencing.md`).
- **Decision**: Add per-key/per-path invalidation epoch fencing to `createIsrEngine()` and `createTagCache().getOrSet()`, enforce `maxPendingQueue` + `maxBufferedAmountBytes` + `maxSeenEvents` bounds in `createChannelClient()`, implement transactional `rollbackOn(driver)` in `createMigrationRunner()`, and fail closed on checksum drift in `valdevra migrate up`.
- **Consequences**: Eliminates stale cache write-back races under concurrent bursts, caps WebSocket client memory/backpressure, guarantees atomic SQL `down` migrations, and passes automated stress tests across 40-way ISR herds, 30-way cache stampedes, WS reconnects, and end-to-end CLI pipelines.

## TDR-016: MCP Tool Timeout Racing, Server Benchmark Telemetry & Studio/Sandbox Subpath Parity

- **Context**: `createMcpServer()`'s `tools/call` handler previously awaited `tool.run()` without racing `tool.timeoutMs` or `invocation.signal`, risking hung JSON-RPC calls; `server.ts` did not close `mcpServer` on shutdown or expose live Node benchmark metrics; and the interactive Studio sandbox, `BenchmarksView`, and `CliView` lacked parity with the 16 `@valdevra/core/*` subpaths, 10-suite profiler, and newly implemented `lint`/`preview`/`cache`/`bench` CLI commands.
- **Decision**: Race `tool.run()` against `tool.timeoutMs` and `invocation.signal` inside `@valdevra/ai-protocols` (`mcp.ts`), mapping breaches to `ValdevraAiError('TIMEOUT' | 'CANCELLED', ...)` safely returned as MCP `{ isError: true }`; expose `GET /api/valdevra/benchmarks` (`captureBenchmarkSnapshot()`) and close `serverAi.mcpServer` inside `attachGracefulShutdown` in `server.ts`; expand `sandbox.ts` with `@valdevra/core/*` subpath stripping and native-view/form/compiler/styles/i18n/security presets; and upgrade `BenchmarksView` (Browser Thread vs. Node Server toggle, 10-suite summary strip) and `CliView` (command recipes + View/Form/i18n scaffold toggles).
- **Consequences**: Prevents hung MCP tool invocations and unclosed shutdown listeners, enables apples-to-apples browser vs. Node 10-suite benchmarking in Studio, and ensures every `@valdevra/core/*` subpath preset executes natively in the browser sandbox.

## TDR-017: A2A Stream Cancellation, Deployer Sanitization, View Stream Parity & 15-Check Core Audit

- **Context**: `createA2aServer()`'s `message/stream` SSE endpoint needed to abort running agent turns when an HTTP peer disconnects or cancels its `ReadableStream`, prevent `tasks/cancel` from mutating already terminal tasks (`completed`/`failed`/`rejected`), and redact `-32603` internal error strings when `!exposeErrors`. Concurrently, `deployers.ts` interpolated config slugs/ports directly into TOML/Docker/CLI strings, `renderViewToStream()` lagged `renderViewToString()` on `trustedHtml`/`sanitizedHtml`, `valdevra lint` flagged internal `mountView()` DOM sink lines lacking suppression directives, and `runUniversalCoreAudit()` still covered only 12 checks from Phases 1–12.
- **Decision**: Wire `AbortController` + `ReadableStream.cancel()` propagation and terminal-state `-32002` guards across `a2a.ts`; clamp ports (`1..65535`) and sanitize slugs/dates in `deployers.ts`; unify `trustedHtml` and `sanitizedHtml` (`sanitizeHtmlSubset()`) across `renderViewToString()`, `renderViewToStream()`, and `mountView()` in `view.ts`; add `// valdevra-lint-ignore <CODE>` directive parsing in `cli.ts`; expand `runUniversalCoreAudit()` in `audit.ts` to 15 portable browser/edge/node checks covering Phases 13–17 (`native-view-forms-compiler`, `styles-i18n-seo-a11y`, `security-tagcache-reactive`); and align `OverviewView.tsx` copy/CTAs.
- **Consequences**: Eliminates dangling SSE agent turns, injection vectors in generated deploy manifests, SSR-vs-stream sanitization drift, and stale audit/UI assertions, achieving a `100/100` `valdevra lint` score and `15/15` `valdevra doctor` audit pass.


