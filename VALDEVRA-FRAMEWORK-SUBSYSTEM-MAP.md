# Valdevra.js (`VWF`) — Subsystem & Module Map

**Last synchronized:** `2026-12-25` (`ADR-249`)  
Source root: `src/valdevra/` (`58` top-level files plus `src/valdevra/ai/` and optional `src/valdevra/analytics/`). Detailed rendering subsystem inventory: [docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md](./docs/rendering/RENDERING-IMPLEMENTATION-STATUS.md).

| Subsystem Group | Modules (`src/valdevra/`) | Published Export(s) |
| --- | --- | --- |
| **Core Kernel & DI** | `runtime.ts`, `di.ts`, `governance.ts`, `runtimeInternals.ts` | `@valdevra/core`, `./runtime`, `./di`, `./governance` |
| **Reactivity & State** | `signals.ts`, `store.ts` | `@valdevra/core/signals`, `@valdevra/core/store` |
| **Native Component & Rendering** | `view.ts`, `viewComponents.ts`, `viewProComponents.ts`, `viewInterop.ts`, `htmlInternals.ts` | `@valdevra/core/view`, `@valdevra/core/ui` |
| **Forms & Validation** | `form.ts`, `validator.ts`, `adapters.ts` | `@valdevra/core/form`, `@valdevra/core/validator`, `@valdevra/core/adapters` |
| **Compiler & Build Analysis** | `compiler.ts`, `analyzer.ts`, `codegen.ts` | `@valdevra/core/compiler`, `@valdevra/cli` |
| **Routing & Data Loading** | `router.ts`, `data.ts` | `@valdevra/core/router`, `@valdevra/core/data` |
| **Styles, i18n, SEO & A11y** | `styles.ts`, `i18n.ts`, `seoA11y.ts` | `@valdevra/core/styles`, `@valdevra/core/i18n`, `@valdevra/core/seo` |
| **Security, Config, Telemetry & Analytics** | `security.ts`, `env.ts`, `config.ts`, `integrations.ts`, `telemetry.ts`, `audit.ts`, `analytics/*` | `@valdevra/core/security`, `@valdevra/core/config`, `@valdevra/core/integrations`, `@valdevra/core/telemetry` |
| **Testing & Benchmarks** | `testing.ts`, `testRunner.ts`, `testHttp.ts`, `benchmarks.ts`, `sandbox.ts` | `@valdevra/core/testing`, `@valdevra/server` |
| **HTTP, SSR, Streaming & RSC** | `edgeHttp.ts`, `middleware.ts`, `ssr.ts`, `staticRender.ts`, `streaming.ts`, `rsc.ts`, `rscClient.tsx` | `@valdevra/server`, `@valdevra/react` |
| **Persistence, Auth & Ops** | `repository.ts`, `auth.ts`, `tenancy.ts`, `storage.ts`, `artifacts.ts`, `cloudArtifacts.ts`, `realtime.ts`, `jobs.ts`, `workflow.ts`, `graphql.ts`, `openapi.ts`, `deployers.ts` | `@valdevra/server` |
| **CLI & React Bindings** | `cli.ts`, `react.tsx` | `@valdevra/cli`, `@valdevra/react`, `@valdevra/react/server` |
| **Opt-in AI Platform** | `ai/*`, `aiServerRuntime.ts` | `@valdevra/ai-core`, `ai-models`, `ai-agents`, `ai-memory`, `ai-protocols`, `ai-evals` |
