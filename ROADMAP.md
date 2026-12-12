# VWF Roadmap & Implementation Matrix

Every capability in this repository is tracked with strict honesty against actual compiled code and executed tests:

- **IMPLEMENTED**: Source code exists in the repository with strict TypeScript types.
- **TESTED**: Verified via automated `node --test` / `tsx --test` assertions.
- **VERIFIED**: Exercised end-to-end against the live server / browser Studio runtime.
- **PLANNED**: Specified in the VWF architecture directive, not yet implemented.

| Engine / Subsystem | Status | Location | Notes |
| --- | --- | --- | --- |
| Core Application Runtime & Pro SDK (`createValdevraApp`, `definePlugin`) | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/runtime.ts`, `packages/core` | Topological module & plugin resolution (`requires`/`provides`), SemVer SDK guard, extension points, capability registry, `checkHealth` probes, isolated `runInRequestScope`, LIFO `registerResource`, atomic rollback (`/api/valdevra/runtime`) |
| Signals, Store & SWR Cache | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/signals.ts`, `store.ts` | DAG reactivity, undo/redo snapshots, stale-while-revalidate deduplication |
| Zero-Dep Validator & Env Loader | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/validator.ts`, `env.ts` | Runtime type parsing, transforms, JSON Schema emission, bi-directional Standard Schema v1 (`~standard`) & Zod adapter |
| DI Container | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/di.ts` | Singleton, scoped, transient lifetimes, `tryResolve`, `validateGraph()` cycle/dependency check & `dispose()` |
| React 19 Engine (`@valdevra/react` + `@valdevra/react/server`) | `IMPLEMENTED` / `TESTED` | `src/valdevra/react.tsx`, `packages/react` | Browser-safe hooks/boundaries/islands separated from `react-dom/server` SSR helper |
| Router, Middleware & Edge Fetch Adapter | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/router.ts`, `middleware.ts`, `edgeHttp.ts` | Web `Request -> Response`, fail-closed `authRequired`, `validateBody`/`validateQuery`, configurable `securityHeaders`, HMAC cookies, CSRF, ETag `304` cache |
| Streaming SSR, Islands & Preload Links | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/streaming.ts` | `ReadableStream` chunked SSR + per-island error recovery + `/api/valdevra/stream-demo` |
| Typed Repository, SQL Compiler & Migrations | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/repository.ts` | In-memory + `postgres`/`sqlite` parameterized SQL compiler, transactions & `insertOn`/`executeOn` SQL pool bridge |
| Auth (HS256 JWT, API Keys) & RBAC/ABAC Policy Guards | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/auth.ts` | Web Crypto HMAC JWT, SHA-256 hashed API keys, `definePolicy` |
| Observability (W3C Traceparent, Prometheus Metrics, Error Boundary) | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/telemetry.ts` | Server `/api/valdevra/telemetry` + `/api/valdevra/metrics` + p50/p95/p99 histograms |
| Background Jobs, Cron Scheduler & EventBus | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/jobs.ts` | Exponential backoff retries, DLQ, 5-field UTC cron |
| Runnable Valdevra CLI, Starter Exporter & Codegen | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/cli.ts`, `codegen.ts`, `packages/cli` | `valdevra create/generate/test/typecheck/lint/build/info/doctor/audit` + ZIP starter + Resource CRUD & Plugin SDK scaffolder |
| Real-Time WebSocket Pub-Sub Hub | `IMPLEMENTED` / `TESTED` / `VERIFIED` | `src/valdevra/realtime.ts`, `server.ts` | Multi-room presence & idempotent broadcasts (`/ws/channels`) |
| React Server Components (Flight Wire Protocol) | `PLANNED` | — | Distinct from Streaming SSR; scheduled for VWF Phase 2 |
| GraphQL API Engine | `PLANNED` | — | REST + OpenAPI 3.1 currently implemented |
| OAuth 2.0 / OIDC / MFA Providers | `PLANNED` | — | HS256 JWT + API Key + RBAC currently implemented |
| Redis / Distributed Cache Adapter & Multi-Tenancy Engine | `PLANNED` | — | In-memory response & query caches currently implemented |
| Live PostgreSQL / SQLite Wire Driver Execution | `PLANNED` | — | Query compiler & in-memory transactional repository implemented |
| Docker / CI/CD & Edge Platform CLI Deployers | `PLANNED` | — | ZIP starter & Web Fetch worker adapter currently implemented |
