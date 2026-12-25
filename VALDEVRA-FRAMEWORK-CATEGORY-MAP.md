# Valdevra.js (`VWF`) — 38-Domain Framework Map (36 Canonical Categories + 2 Explicit Domains)

**Last synchronized:** `2026-12-25` (`ADR-249`)  
**Status legend:** `VERIFIED` = passing local automated verification gates & regression suites; `PARTIAL` = implemented and locally tested, with explicit external/manual evidence gates still open. Full evidence & PRO maturity scoring details live in [VALDEVRA-PRO-MATURITY-REPORT.md](./VALDEVRA-PRO-MATURITY-REPORT.md), [docs/CAPABILITY_AUDIT.md](./docs/CAPABILITY_AUDIT.md), and [VALDEVRA-IMPLEMENTATION-STATUS.md](./VALDEVRA-IMPLEMENTATION-STATUS.md).

| # | Category / Domain | Primary Modules / Packages | Status |
| ---: | --- | --- | --- |
| 01 | Project Foundation & Governance | `package.json`, `SECURITY.md`, `CONTRIBUTING.md`, `VALDEVRA-DECISIONS/`, `.github/` | `PARTIAL` (GitHub Dependabot alert activation pending repo admin toggle) |
| 02 | Monorepo & Package Infrastructure | 11 `@valdevra/*` packages, `scripts/{build-packages,verify-pack,check-declarations}.mjs` | `VERIFIED` |
| 03 | Core SDK | `src/valdevra/{runtime,di,governance}.ts`, `@valdevra/core` | `VERIFIED` |
| 04 | Native Runtime Engine | `src/valdevra/runtime.ts`, `@valdevra/core/runtime` | `VERIFIED` |
| 05 | Component System | `src/valdevra/{view,viewComponents,viewProComponents,viewInterop}.ts`, `@valdevra/core/{view,ui}` | `PARTIAL` (manual screen-reader / Firefox / WebKit matrix across 67 UI components open) |
| 06 | Rendering Engine | `src/valdevra/{view,ssr,streaming,rsc,htmlInternals}.ts`, `docs/rendering/` | `VERIFIED` |
| 07 | Reactivity & State Engine | `src/valdevra/{signals,store}.ts`, `@valdevra/core/{signals,store}` | `VERIFIED` |
| 08 | Compiler & Transformation Engine | `src/valdevra/{compiler,analyzer,codegen}.ts`, `@valdevra/core/compiler` | `VERIFIED` |
| 09 | Build & Bundling System | `vite.config.ts`, `scripts/{build-packages,build-server}.mjs`, `src/valdevra/analyzer.ts` | `VERIFIED` |
| 10 | Routing & Navigation | `src/valdevra/router.ts`, `@valdevra/core/router` | `VERIFIED` |
| 11 | Server & HTTP Infrastructure | `src/valdevra/{edgeHttp,middleware,tenancy}.ts`, `server.ts`, `@valdevra/server` | `VERIFIED` |
| 12 | SSR, Static Generation & Hydration | `src/valdevra/{ssr,staticRender,streaming,rsc,rscClient.tsx}.ts*` | `VERIFIED` |
| 13 | Data Loading & Server Actions | `src/valdevra/data.ts`, `@valdevra/core/data`, `@valdevra/react` | `VERIFIED` |
| 14 | API Framework | `src/valdevra/{openapi,graphql,edgeHttp}.ts`, `@valdevra/server` | `VERIFIED` |
| 15 | Forms & Validation | `src/valdevra/{form,validator}.ts`, `@valdevra/core/{form,validator}` | `VERIFIED` |
| 16 | Database Infrastructure | `src/valdevra/repository.ts`, `@valdevra/server` | `VERIFIED` |
| 17 | Authentication & Authorization | `src/valdevra/auth.ts`, `@valdevra/server` | `VERIFIED` |
| 18 | Security Engine | `src/valdevra/{security,htmlInternals,audit}.ts`, `@valdevra/core/security` | `VERIFIED` |
| 19 | Caching Engine | `src/valdevra/{store,adapters,edgeHttp,ssr,staticRender}.ts` | `VERIFIED` |
| 20 | Styling & Asset System | `src/valdevra/styles.ts`, `@valdevra/core/styles` | `VERIFIED` |
| 21 | Internationalization | `src/valdevra/i18n.ts`, `@valdevra/core/i18n` | `VERIFIED` |
| 22 | SEO & Metadata | `src/valdevra/seoA11y.ts`, `@valdevra/core/seo` | `VERIFIED` |
| 23 | Real-Time Infrastructure | `src/valdevra/{realtime,streaming}.ts`, `@valdevra/server` | `VERIFIED` |
| 24 | Background Jobs & Workers | `src/valdevra/{jobs,workflow}.ts`, `@valdevra/server` | `VERIFIED` |
| 25 | Storage Infrastructure | `src/valdevra/{storage,artifacts,cloudArtifacts}.ts`, `@valdevra/server` | `VERIFIED` |
| 26 | Plugin & Extension System | `src/valdevra/{runtime,di,governance}.ts`, `@valdevra/core` | `VERIFIED` |
| 27 | Configuration & Environment System | `src/valdevra/{config,env,integrations}.ts`, `@valdevra/core/{config,integrations}` | `VERIFIED` |
| 28 | Observability & Diagnostics | `src/valdevra/{telemetry,audit}.ts`, `@valdevra/core/telemetry` | `VERIFIED` |
| 29 | Command-Line Interface | `src/valdevra/{cli,codegen}.ts`, `@valdevra/cli` | `VERIFIED` |
| 30 | Development Server & HMR | `src/valdevra/{cli,compiler}.ts`, `@valdevra/cli` | `VERIFIED` |
| 31 | Testing Infrastructure | `src/valdevra/{testing,testRunner,testHttp}.ts`, `@valdevra/core/testing` | `VERIFIED` |
| 32 | TypeScript & Developer Experience | `tsconfig*.json`, `@valdevra/types`, `scripts/check-declarations.mjs` | `VERIFIED` |
| 33 | Accessibility | `src/valdevra/{seoA11y,testing}.ts`, `src/index.css`, Studio UI | `PARTIAL` (manual screen-reader & modal AXE sweeps open) |
| 34 | Performance Engineering | `src/valdevra/benchmarks.ts`, `scripts/benchmark-*.mjs`, `docs/PERFORMANCE.md` | `PARTIAL` (sustained DB load & multi-hour soak open) |
| 35 | Deployment & Production Operations | `src/valdevra/deployers.ts`, `server.ts`, `scripts/test-production-server.mjs` | `PARTIAL` (hosted Ubuntu CI & live provider deploys open) |
| 36 | Documentation & Developer Ecosystem | `README.md`, `docs/`, `packages/*/README.md`, `VALDEVRA-*.md` | `PARTIAL` (npm publication & external consumer feedback open) |
| 37 | AI Platform Engine *(explicit opt-in domain)* | `@valdevra/ai-{core,models,agents,memory,protocols,evals}`, `src/valdevra/ai/` | `PARTIAL` (local suites pass; live external LLM provider keys unverified) |
| 38 | Integration & Secret Management Engine *(explicit domain)* | `src/valdevra/{integrations,governance,security}.ts`, `@valdevra/core/integrations` | `PARTIAL` (local suites pass; live third-party provider credentials remain external) |
