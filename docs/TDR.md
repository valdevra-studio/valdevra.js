# Technical Decision Records (TDR)

## TDR-001: Zero-Dependency Portable Core & Strict Platform Separation

- **Context**: Full-stack React apps run across Node.js servers, browser bundles, and Web Fetch edge workers. Mixing `node:*` APIs or `react-dom/server` into shared imports breaks browser bundling and lightweight server tests.
- **Decision**: Keep `@valdevra/core` (`packages/core`) at `0` runtime dependencies with zero `react`, `react-dom`, or `node:*` imports. Isolate React UI hooks into `@valdevra/react` (`peerDependencies`), React SSR into `@valdevra/react/server`, and HTTP/SQL/Auth/CLI into `@valdevra/server` and `@valdevra/cli`.
- **Consequences**: `@valdevra/core` bundles cleanly to ~52 KB minified for browser/edge and passes isolated `esbuild --platform=browser` checks in CI.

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

